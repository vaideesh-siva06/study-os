"use client";

import { tryGemini } from "@/lib/gemini";
import { tryOnDevice, warmUpOnDevice } from "@/lib/ondevice";
import { useEffect, useRef, useState } from "react";
import { useConfirm } from "@/components/ConfirmModal";
import MicPicker from "@/components/MicPicker";
import { useMicrophone } from "@/lib/useMicrophone";
import { FiHeadphones, FiImage, FiMessageSquare, FiMic, FiPlus, FiSend, FiSquare, FiTrash2, FiX } from "react-icons/fi";
import { saveSet } from "@/lib/flashcards";
import { saveQuiz } from "@/lib/quizzes";
import { saveGuide } from "@/lib/guides";
import { deleteChat, listChats, loadChat, saveChat, type ChatSummary } from "@/lib/chats";
import { api } from "@/lib/api";
import PageHeader from "@/components/PageHeader";
import SpinningStar from "@/components/SpinningStar";
import Markdown from "@/components/Markdown";
import { Reveal } from "../../components/motion";
import { useAuth } from "@/context/AuthContext";

type Msg = { role: "user" | "ai"; text: string; images?: string[]; video?: string; model?: string }; // images: downscaled JPEG data URLs; video: rendered explainer id

const MAX_IMAGES = 4;

/** Downscale an image file to at most 1024px and re-encode as JPEG so it stays small enough to send and save. */
async function toDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}

const genericStarters = ["Summarize my study materials", "Quiz me on what I've uploaded", "Help me plan my study week"];

/** Build suggestions from the user's own materials; fall back to generic ones. */
function buildStarters(names: string[]): string[] {
  const topics = names
    .map((n) => n.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 3);
  if (topics.length === 0) return genericStarters;
  const out = [`Summarize ${topics[0]}`, `Quiz me on ${topics[topics.length > 1 ? 1 : 0]}`, ...(topics[2] ? [`Make flashcards for ${topics[2]}`] : [genericStarters[2]])];
  return out;
}

export default function TutorPage() {
  const [ask, confirmModal] = useConfirm();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chatId, setChatId] = useState(() => crypto.randomUUID());
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [pending, setPending] = useState<string[]>([]); // images attached to the next message
  const fileInput = useRef<HTMLInputElement>(null);
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false); // a request is in flight (from send until the reply finishes streaming)
  const abortRef = useRef<AbortController | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [starters, setStarters] = useState(genericStarters);
  const [listening, setListening] = useState(false);
  const [speechOk, setSpeechOk] = useState(false);
  const rec = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const mic = useMicrophone(); // which microphone voice input listens to
  const end = useRef<HTMLDivElement>(null);
  const { user } = useAuth();

  const refreshChats = () =>
    listChats()
      .then(setChats)
      .catch((e) => setNotice(`Couldn't load saved chats: ${e.message}`));

  // Saving must never break the conversation itself.
  const persist = (id: string, m: Msg[]) =>
    saveChat(id, m).catch((e) => setNotice(`Couldn't save this chat: ${e.message}`));

  useEffect(() => {
    void refreshChats();
    api
      .get("/materials")
      .then(({ data }) => setStarters(buildStarters((data.materials as { name: string }[]).map((m) => m.name))))
      .catch(() => {});
  }, []);

  // Voice input via the browser's Web Speech API (not available in every browser).
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    setSpeechOk(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => rec.current?.stop();
  }, []);

  const toggleMic = async () => {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const w = window as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR();
    r.lang = navigator.language || "en-US";
    r.continuous = true;
    r.interimResults = true;
    const base = text.trim();
    let heard = "";
    r.onresult = (e: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      heard = "";
      for (let i = 0; i < e.results.length; i++) heard += e.results[i][0].transcript;
    };
    r.onerror = (e: { error: string }) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") setNotice("Microphone access is blocked. Allow it in your browser settings to use voice input.");
      else if (e.error === "audio-capture") setNotice("Couldn't use that microphone. Pick another one with the arrow next to the mic button, or use the system default.");
      else if (e.error !== "no-speech" && e.error !== "aborted") setNotice("Voice input stopped unexpectedly.");
    };
    // The words only appear in the box once the user stops listening.
    r.onend = () => {
      setListening(false);
      mic.release();
      const said = heard.trim();
      if (said) setText((base ? base + " " : "") + said);
    };
    rec.current = r;
    setNotice("");
    setListening(true);
    const track = await mic.acquire(setNotice); // the mic chosen in the picker (undefined = system default)
    try {
      if (track) r.start(track);
      else r.start();
    } catch {
      setListening(false);
      mic.release();
      setNotice("Voice input couldn't start.");
    }
  };

  // ── Voice conversation: listen -> send to the tutor -> speak the reply -> listen again ──
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceState, setVoiceState] = useState<"listening" | "thinking" | "speaking">("listening");
  const [heardNow, setHeardNow] = useState("");
  const voiceOn = useRef(false);
  const vrec = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [ttsOk, setTtsOk] = useState(false);
  useEffect(() => setTtsOk("speechSynthesis" in window), []);

  const plainSpeech = (t: string) =>
    t.replace(/\*\*Sources:\*\*[\s\S]*$/, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`#>]+/g, "").replace(/^\s*[-•]\s+/gm, "").replace(/\s+/g, " ").trim();

  /** Pick the most natural-sounding voice the browser/OS offers (all free, built in). */
  const bestVoice = () => {
    const lang = (navigator.language || "en-US").slice(0, 2);
    const score = (v: SpeechSynthesisVoice) =>
      (v.lang.startsWith(lang) ? 100 : 0) +
      (/natural|neural/i.test(v.name) ? 50 : 0) +
      (/premium|enhanced/i.test(v.name) ? 40 : 0) +
      (/google/i.test(v.name) ? 30 : 0) +
      (/samantha|ava|allison|serena|daniel|karen/i.test(v.name) ? 20 : 0) +
      (v.localService ? 0 : 5) -
      (/compact|novelty|fred|zarvox|bad news|bells|whisper/i.test(v.name) ? 100 : 0);
    return window.speechSynthesis.getVoices().sort((a, b) => score(b) - score(a))[0];
  };

  const listenTurn = async () => {
    if (!voiceOn.current) return;
    const w = window as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    const r = new SR();
    r.lang = navigator.language || "en-US";
    r.interimResults = true;
    let heard = "";
    let failed = false;
    r.onresult = (e: any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      heard = "";
      for (let i = 0; i < e.results.length; i++) heard += e.results[i][0].transcript;
      setHeardNow(heard);
    };
    r.onerror = (e: { error: string }) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        failed = true;
        setNotice("Microphone access is blocked. Allow it in your browser settings to use voice.");
        stopVoice();
      } else if (e.error === "audio-capture") {
        failed = true;
        setNotice("Couldn't use that microphone. Pick another one, or use the system default.");
        stopVoice();
      }
    };
    r.onend = async () => {
      if (!voiceOn.current || failed) return;
      const said = heard.trim();
      if (!said) return listenTurn(); // silence: keep listening
      setVoiceState("thinking");
      const reply = await sendRef.current(said, true);
      if (!voiceOn.current) return;
      speak(plainSpeech(reply || "Sorry, I didn't catch that."));
    };
    vrec.current = r;
    setHeardNow("");
    setVoiceState("listening");
    const track = await mic.acquire(setNotice); // reused across turns while the same mic stays selected
    if (!voiceOn.current) return;
    try { if (track) r.start(track); else r.start(); } catch { /* already started */ }
  };

  // Optional free, open-source neural voice (Kokoro-82M) that runs in the browser after a one-time download.
  const [hq, setHq] = useState(false);
  const [hqStatus, setHqStatus] = useState<"" | "loading" | "ready" | "failed">("");
  const [hqPct, setHqPct] = useState(0);
  const kokoro = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const speakId = useRef(0);
  const stopPlay = useRef<(() => void) | null>(null);
  const utter = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    try { setHq(localStorage.getItem("voiceHQ") === "1"); } catch { /* storage unavailable */ }
  }, []);

  const loadKokoro = async () => {
    if (kokoro.current) return setHqStatus("ready");
    setHqStatus("loading");
    try {
      const { KokoroTTS } = await import("kokoro-js");
      const gpu = "gpu" in navigator;
      kokoro.current = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
        dtype: gpu ? "fp32" : "q8",
        device: gpu ? "webgpu" : "wasm",
        progress_callback: (p: { status?: string; progress?: number }) => { if (p.status === "progress" && p.progress) setHqPct(Math.round(p.progress)); },
      });
      setHqStatus("ready");
    } catch (e) {
      console.error("Kokoro failed to load:", e);
      setHq(false);
      setHqStatus("failed");
    }
  };

  const toggleHq = () => {
    const next = !hq;
    setHq(next);
    try { localStorage.setItem("voiceHQ", next ? "1" : "0"); } catch { /* ignore */ }
    if (next) void loadKokoro();
  };

  const stopSpeech = () => {
    speakId.current++;
    stopPlay.current?.();
    if (utter.current) utter.current.onend = utter.current.onerror = null;
    window.speechSynthesis?.cancel();
  };

  const speakBrowser = (t: string) => {
    const u = new SpeechSynthesisUtterance(t);
    const v = bestVoice();
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = 1.02;
    u.onend = u.onerror = () => { if (voiceOn.current) listenTurn(); };
    utter.current = u;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };

  const speakHQ = async (t: string) => {
    const id = ++speakId.current;
    try {
      const parts = t.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [t];
      const gen = (x: string): Promise<string> => kokoro.current.generate(x, { voice: "af_heart" }).then((a: { toBlob: () => Blob }) => URL.createObjectURL(a.toBlob()));
      let next = gen(parts[0]);
      for (let i = 0; i < parts.length; i++) {
        const url = await next;
        if (id !== speakId.current) return URL.revokeObjectURL(url);
        if (i + 1 < parts.length) next = gen(parts[i + 1]); // prepare the next sentence while this one plays
        await new Promise<void>((done) => {
          const audio = new Audio(url);
          stopPlay.current = () => { audio.pause(); done(); };
          audio.onended = audio.onerror = () => done();
          audio.play().catch(() => done());
        });
        URL.revokeObjectURL(url);
        if (id !== speakId.current) return;
      }
      if (voiceOn.current) listenTurn();
    } catch (e) {
      console.error("Natural voice failed, using the browser voice:", e);
      if (id === speakId.current && voiceOn.current) speakBrowser(t);
    }
  };

  const speak = (t: string) => {
    setVoiceState("speaking");
    if (hq && kokoro.current) void speakHQ(t);
    else speakBrowser(t);
  };

  const startVoice = () => {
    if (busy) return;
    rec.current?.stop();
    voiceOn.current = true;
    setVoiceOpen(true);
    if (hq) void loadKokoro();
    listenTurn();
  };

  function stopVoice() {
    voiceOn.current = false;
    vrec.current?.stop();
    mic.release();
    stopSpeech();
    setVoiceOpen(false);
  }

  // Tapping the circle while the tutor talks interrupts it and starts listening.
  const tapCircle = () => {
    if (voiceState === "speaking") {
      stopSpeech();
      listenTurn();
    }
  };

  useEffect(() => {
    if (!voiceOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && stopVoice();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [voiceOpen]);
  useEffect(() => () => { voiceOn.current = false; window.speechSynthesis?.cancel(); }, []);

  const newChat = () => {
    if (busy) return;
    setChatId(crypto.randomUUID());
    setMsgs([]);
  };

  const openChat = async (id: string) => {
    if (busy || id === chatId) return;
    try {
      setMsgs(await loadChat(id));
      setChatId(id);
    } catch {
      setNotice("Couldn't open that chat.");
    }
  };

  const removeChat = async (id: string) => {
    if (busy || !(await ask("Delete this chat?"))) return;
    try {
      await deleteChat(id);
      setChats((c) => c.filter((x) => x.id !== id));
      if (id === chatId) newChat();
    } catch {
      setNotice("Couldn't delete that chat.");
    }
  };

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, typing]);

  const addImages = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    try {
      const urls = await Promise.all(imgs.slice(0, MAX_IMAGES).map(toDataUrl));
      setPending((p) => [...p, ...urls].slice(0, MAX_IMAGES));
    } catch {
      setNotice("Couldn't read that image. Try a PNG, JPEG or WebP file.");
    }
  };

  const send = async (t: string, voice = false): Promise<string | undefined> => {
    const v = t.trim();
    const images = voice ? [] : pending;
    if ((!v && !images.length) || busy) return;
    rec.current?.stop();
    const history: Msg[] = [...msgs, { role: "user", text: v, ...(images.length ? { images } : {}) }];
    setMsgs(history);
    setText("");
    setPending([]);
    setTyping(true);
    setBusy(true);
    setSteps([]);
    setNotice("");
    const abort = new AbortController();
    abortRef.current = abort;
    await persist(chatId, history); // save the user's message before the model answers
    let spoken = ""; // what voice mode reads aloud
    let model: string | undefined; // which model is answering
    let partial = ""; // reply text received so far (kept if the student stops generation)
    try {
      // Order: cloud Gemini (Firebase AI Logic, multimodal) -> Gemini Nano on-device -> Ollama server (/api/tutor). Materials and study artifacts go straight to the server.
      const res = (await tryGemini(history, voice, abort.signal)) ?? (await tryOnDevice(history, voice, abort.signal)) ?? (await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history, voice }),
        signal: abort.signal,
      }));
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || "Request failed");
      }
      // The server streams one JSON event per line: status steps, answer text, or a finished flashcard/quiz/guide.
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let reply = "";
      let started = false;
      let final: Msg | null = null;
      const handle = async (line: string) => {
        if (!line.trim()) return;
        const ev = JSON.parse(line);
        if (ev.type === "status") {
          setSteps((s) => [...s, ev.text]);
        } else if (ev.type === "model") {
          model = ev.name;
        } else if (ev.type === "delta") {
          reply += ev.text;
          partial = reply;
          const snapshot = reply;
          const first = !started;
          started = true;
          setTyping(false);
          // First chunk adds the AI bubble; later chunks update it in place.
          setMsgs((m) => (first ? [...m, { role: "ai", text: snapshot, ...(model ? { model } : {}) }] : [...m.slice(0, -1), { role: "ai", text: snapshot, ...(model ? { model } : {}) }]));
        } else if (ev.type === "error") {
          throw new Error(ev.error);
        } else if (ev.type === "result") {
          // Flashcard, quiz and guide agents: save the result and show it in the chat.
          let note = "";
          try {
            if (ev.kind === "video") {
              // Already stored server-side; the chat just references it.
            } else if (ev.kind === "guide") {
              await saveGuide(ev.guide);
              note = "\n\nSaved to your Study Guides page.";
            } else if (ev.kind === "quiz") {
              await saveQuiz(ev.quiz);
              note = "\n\nSaved to your Practice Quizzes page.";
            } else {
              await saveSet(ev.set);
              note = "\n\nSaved to your Flashcards page.";
            }
          } catch (e) {
            note = `\n\n(Couldn't save it: ${(e as Error).message})`;
          }
          final = { role: "ai", text: ev.text + note, ...(model ? { model } : {}), ...(ev.kind === "video" ? { video: ev.videoId } : {}) };
          setMsgs((m) => [...m, final!]);
          setTyping(false);
        }
      };
      for (; ;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) await handle(line);
      }
      await handle(buffer);
      const saved = final ?? (reply ? { role: "ai" as const, text: reply, ...(model ? { model } : {}) } : null);
      spoken = final ? "Done. I made that and saved it. You can see it in the chat." : reply;
      if (saved) await persist(chatId, [...history, saved]);
    } catch (e) {
      if (abort.signal.aborted) {
        // The student pressed Stop: keep whatever text already arrived, add nothing else.
        spoken = "";
        if (partial) await persist(chatId, [...history, { role: "ai", text: partial, ...(model ? { model } : {}) }]);
      } else {
        console.error(e);
        const detail = e instanceof Error ? e.message : "";
        spoken = "Sorry, I couldn't get a response.";
        setMsgs((m) => [...m, { role: "ai", text: `Sorry — I couldn't get a response. ${detail}`.trim() }]);
      }
    } finally {
      setTyping(false);
      setBusy(false);
      abortRef.current = null;
      void refreshChats();
    }
    return spoken;
  };
  const sendRef = useRef(send);
  sendRef.current = send; // voice callbacks always call the latest send (fresh messages)

  const empty = msgs.length === 0 && !typing;

  const composer = (big: boolean) => {
    const btn = `grid shrink-0 cursor-pointer place-items-center rounded-full border-2 border-ink transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 ${big ? "size-11 text-lg" : "size-9 text-base"}`;
    return (
      <div className={`w-full ${big ? "max-w-xl" : ""}`}>
      {pending.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label="Attached images">
          {pending.map((src, n) => (
            <li key={n} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Attached image ${n + 1}`} className="h-20 w-20 rounded-xl border-2 border-ink object-cover" />
              <button type="button" onClick={() => setPending((p) => p.filter((_, j) => j !== n))} aria-label={`Remove image ${n + 1}`} className="absolute -right-2 -top-2 grid size-6 cursor-pointer place-items-center rounded-full border-2 border-ink bg-coral text-xs"><FiX /></button>
            </li>
          ))}
        </ul>
      )}
      {/* One rounded box holds the text field and the image / mic / voice / send buttons. */}
      <form
        onSubmit={(e) => { e.preventDefault(); send(text); }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files") && !busy) { e.preventDefault(); setDragOver(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false); }}
        onDrop={(e) => {
          setDragOver(false);
          const files = Array.from(e.dataTransfer.files);
          if (busy || !files.some((f) => f.type.startsWith("image/"))) return;
          e.preventDefault();
          void addImages(files);
        }}
        className={`flex w-full items-end gap-2 border-2 ${dragOver ? "border-dashed border-indigo bg-lemon/40" : "border-ink bg-white"} focus-within:shadow-[3px_3px_0_var(--color-indigo)] ${big ? "rounded-2xl py-2 pl-3 pr-2 shadow-[4px_4px_0_var(--color-ink)]" : "rounded-xl py-1.5 pl-2 pr-1.5"}`}
      >
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => { void addImages(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <button type="button" onClick={() => fileInput.current?.click()} disabled={busy || pending.length >= MAX_IMAGES} aria-label="Attach an image" title="Attach an image" className={`${btn} bg-white`}><FiImage /></button>
        {listening ? (
          <div role="status" aria-label="Listening" className={`flex min-w-0 flex-1 items-center justify-center gap-1 ${big ? "h-11" : "h-9"}`}>
            <style>{"@keyframes mic-bar{0%,100%{transform:scaleY(.25)}50%{transform:scaleY(1)}}"}</style>
            {Array.from({ length: 24 }, (_, i) => (
              <span key={i} aria-hidden className="h-6 w-1 rounded-full bg-indigo" style={{ animation: `mic-bar ${0.7 + (i % 5) * 0.15}s ease-in-out ${(i % 7) * 0.09}s infinite` }} />
            ))}
          </div>
        ) : (
          <textarea
            autoFocus
            rows={1}
            ref={(el) => { if (el && !text) el.style.height = "auto"; }} // shrink back after sending
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              warmUpOnDevice(); // typing is a user gesture, which Chrome requires before it may download the on-device model
              e.target.style.height = "auto"; // auto-grow with content
              e.target.style.height = `${e.target.scrollHeight}px`;
            }}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files);
              if (files.some((f) => f.type.startsWith("image/"))) { e.preventDefault(); void addImages(files); }
            }}
            onKeyDown={(e) => {
              // Enter sends, Shift+Enter inserts a newline (ignore IME composition).
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if ((text.trim() || pending.length) && !busy) send(text);
              }
            }}
            placeholder={big ? "Ask anything about your study materials…" : "Type a message…"}
            aria-label="Message"
            className={`max-h-40 min-w-0 flex-1 resize-none bg-transparent outline-none ${big ? "py-2 text-lg" : "py-1.5 text-sm"}`}
          />
        )}
        {speechOk && <MicPicker mic={mic} />}
        {speechOk && (
          <button type="button" onClick={toggleMic} aria-label={listening ? "Stop voice input" : "Speak your message"} aria-pressed={listening} className={`${btn} ${listening ? "animate-pulse bg-coral" : "bg-white"}`}><FiMic /></button>
        )}
        {speechOk && ttsOk && (
          <button type="button" onClick={startVoice} disabled={busy || listening} aria-label="Talk with the tutor" title="Talk with the tutor" className={`${btn} bg-mint`}><FiHeadphones /></button>
        )}
        {busy ? (
          <button type="button" onClick={() => abortRef.current?.abort()} aria-label="Stop generating" title="Stop generating" className={`${btn} bg-coral`}><FiSquare /></button>
        ) : (
          <button type="submit" disabled={(!text.trim() && !pending.length) || listening} aria-label="Send" className={`${btn} bg-indigo text-white`}><FiSend /></button>
        )}
      </form>
      </div>
    );
  };

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      {confirmModal}
      <div className="mx-auto max-w-[110rem] space-y-6">
        <PageHeader title="AI Tutor" subtitle="Ask anything about your study materials." />

        {notice && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{notice}</p>}

        <div className="grid gap-6 md:grid-cols-[18rem_1fr]">
          <aside className="flex max-h-60 flex-col rounded-3xl border-2 border-ink bg-white p-3 shadow-[4px_4px_0_var(--color-ink)] md:h-[calc(100vh-14rem)] md:max-h-none md:min-h-[420px]">
            <button type="button" onClick={newChat} disabled={busy} className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-ink bg-indigo py-2 text-sm font-bold text-white transition hover:-translate-y-0.5 disabled:opacity-50">
              <FiPlus aria-hidden /> New chat
            </button>
            <p className="px-2 pb-1 pt-3 font-mono text-[11px] font-bold uppercase tracking-widest text-ink/50">Your chats</p>
            <ul className="flex-1 space-y-1.5 overflow-y-auto">
              {chats.length === 0 && <li className="px-2 py-3 text-sm text-ink/55">No saved chats yet.</li>}
              {chats.map((c) => (
                <li key={c.id} className={`group flex items-center rounded-xl border-2 transition ${c.id === chatId ? "border-ink bg-lemon" : "border-transparent hover:border-ink/30 hover:bg-ink/5"}`}>
                  <button type="button" onClick={() => openChat(c.id)} aria-current={c.id === chatId} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm font-medium">
                    <FiMessageSquare aria-hidden className="shrink-0" />
                    <span className="truncate">{c.title}</span>
                  </button>
                  <button type="button" onClick={() => removeChat(c.id)} aria-label={`Delete chat ${c.title}`} className="mr-1 cursor-pointer rounded-lg p-1.5 opacity-60 hover:bg-coral/30 hover:opacity-100"><FiTrash2 aria-hidden /></button>
                </li>
              ))}
            </ul>
          </aside>

          <Reveal variant="up" delay={100}>
            <div className="relative flex h-[calc(100vh-17rem)] min-h-[420px] flex-col md:h-[calc(100vh-14rem)] overflow-hidden rounded-3xl border-2 border-ink bg-white shadow-[8px_8px_0_var(--color-ink)]">
      {voiceOpen && (
        <div role="dialog" aria-modal="true" aria-label="Voice conversation" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-5 bg-ink/95 p-4 text-white">
          <style>{"@keyframes voice-listen{0%,100%{transform:scale(1)}50%{transform:scale(1.12)}}@keyframes voice-speak{0%,100%{transform:scale(1)}25%{transform:scale(1.2)}50%{transform:scale(.95)}75%{transform:scale(1.15)}}@keyframes voice-think{to{transform:rotate(360deg)}}"}</style>
          <button type="button" onClick={tapCircle} aria-label={voiceState === "speaking" ? "Interrupt and speak" : voiceState} className="relative grid size-40 cursor-pointer place-items-center">
            <span aria-hidden className={`absolute inset-0 rounded-full border-4 ${voiceState === "thinking" ? "border-dashed border-lemon" : "border-indigo/60"}`} style={{ animation: voiceState === "thinking" ? "voice-think 2s linear infinite" : `${voiceState === "speaking" ? "voice-speak 1.1s" : "voice-listen 2s"} ease-in-out infinite` }} />
            <span aria-hidden className={`size-28 rounded-full border-2 border-white ${voiceState === "speaking" ? "bg-mint" : voiceState === "thinking" ? "bg-lemon" : "bg-indigo"}`} style={{ animation: voiceState === "thinking" ? undefined : `${voiceState === "speaking" ? "voice-speak 1.1s" : "voice-listen 2s"} ease-in-out infinite` }} />
          </button>
          <div className="text-center" role="status">
            <p className="font-serif text-xl font-black">{voiceState === "listening" ? "Listening…" : voiceState === "thinking" ? "Thinking…" : "Speaking…"}</p>
            <p className="mt-2 min-h-6 max-w-md text-sm text-white/70">{voiceState === "listening" ? heardNow : voiceState === "speaking" ? "Tap the circle to interrupt" : ""}</p>
          </div>
          <MicPicker mic={mic} variant="inline" />
          <button type="button" onClick={toggleHq} aria-pressed={hq} className="cursor-pointer text-xs text-white/70 underline-offset-2 hover:underline">
            {hq ? "✓ " : ""}Natural voice (free, runs on your device){hq && hqStatus === "loading" ? ` — downloading ${hqPct}%` : ""}{hqStatus === "failed" ? " (couldn't load, using the standard voice)" : ""}
          </button>
          <button type="button" onClick={stopVoice} className="cursor-pointer rounded-full border-2 border-white px-5 py-1.5 text-sm font-bold transition hover:bg-white hover:text-ink">End conversation</button>
        </div>
      )}

              {empty ? (
                // Empty chat: big centered prompt, like ChatGPT's home screen.
                <div className="flex flex-1 flex-col items-center justify-center gap-6 overflow-y-auto p-6">
                  <h2 className="text-center font-serif text-3xl font-black leading-tight md:text-4xl">What do you want to study today, {user?.displayName || ""}?</h2>
                  {composer(true)}
                  <div className="flex max-w-xl flex-wrap justify-center gap-2">
                    {starters.map((s) => (
                      <button key={s} type="button" onClick={() => send(s)} className="cursor-pointer rounded-full border-2 border-ink bg-white px-4 py-2 text-sm font-bold transition hover:-translate-y-0.5 hover:bg-mint">{s}</button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex-1 space-y-4 overflow-y-auto p-5">
                    {msgs.map((m, i) => (
                      <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                        {m.role === "user" ? (
                        <div className="max-w-[85%] xl:max-w-3xl rounded-2xl rounded-br-sm border-2 border-ink bg-lemon px-4 py-2.5 text-sm leading-relaxed">
                          {m.images && (
                            <div className={`flex flex-wrap gap-2 ${m.text ? "mb-2" : ""}`}>
                              {m.images.map((src, n) => (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img key={n} src={src} alt={`Uploaded image ${n + 1}`} className="max-h-64 max-w-full rounded-xl border-2 border-ink bg-white object-contain" />
                              ))}
                            </div>
                          )}
                          {m.text && <p className="whitespace-pre-line">{m.text}</p>}
                        </div>
                      ) : (
                        <div className="max-w-[85%] xl:max-w-3xl rounded-2xl rounded-bl-sm border-2 border-ink bg-paper px-4 py-2.5 text-sm">
                          {m.video && <video controls preload="metadata" src={`/api/videos/${m.video}`} className="mb-2 w-full rounded-xl border-2 border-ink bg-black" />}
                          <Markdown>{m.text}</Markdown>
                          {m.model && <p className="mt-2 font-mono text-[11px] text-ink/50">Answered by {m.model}</p>}
                        </div>
                      )}
                      </div>
                    ))}
                    {typing && (
                      <div className="space-y-1.5 pl-2" role="status" aria-label="Tutor is working">
                        {steps.map((st, i) => (
                          <p key={i} className={`flex items-center gap-2 font-mono text-xs ${i === steps.length - 1 ? "font-bold text-ink" : "text-ink/50"}`}>
                            {i === steps.length - 1 && /^(Creating flashcards|Writing a practice quiz|Writing a study guide)$/.test(st) ? (
                              <SpinningStar className="size-3.5 text-indigo" />
                            ) : (
                              <span aria-hidden>{i === steps.length - 1 ? "●" : "✓"}</span>
                            )}
                            <span className={i === steps.length - 1 ? "animate-pulse" : ""}>{st}</span>
                          </p>
                        ))}
                        {steps.length === 0 && (
                          <div className="flex gap-1.5">
                            {[0, 1, 2].map((d) => <span key={d} className="animate-floaty size-2 rounded-full bg-ink/60" style={{ animationDelay: `${d * 150}ms`, animationDuration: "1s" }} />)}
                          </div>
                        )}
                      </div>
                    )}
                    <div ref={end} />
                  </div>
                  <div className="border-t-2 border-ink bg-paper p-3">{composer(false)}</div>
                </>
              )}
            </div>
          </Reveal>
        </div>
      </div>
    </main>
  );
}
