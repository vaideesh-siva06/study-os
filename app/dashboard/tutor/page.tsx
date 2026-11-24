"use client";

import { useEffect, useRef, useState } from "react";
import { FiMessageSquare, FiPlus, FiSend, FiTrash2 } from "react-icons/fi";
import { saveSet } from "@/lib/flashcards";
import { saveQuiz } from "@/lib/quizzes";
import { saveGuide } from "@/lib/guides";
import { deleteChat, listChats, loadChat, saveChat, type ChatSummary } from "@/lib/chats";
import PageHeader from "@/components/PageHeader";
import Markdown from "@/components/Markdown";
import { Reveal } from "../../components/motion";
import { useAuth } from "@/context/AuthContext";

type Msg = { role: "user" | "ai"; text: string };

const starters = ["Explain integration by parts", "Quiz me on derivatives", "Help me plan my finals study"];
const followUps = ["Yes, show an example", "Give me more practice problems", "Explain it simply"];

export default function TutorPage() {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chatId, setChatId] = useState(() => crypto.randomUUID());
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [notice, setNotice] = useState("");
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
  }, []);

  const newChat = () => {
    if (typing) return;
    setChatId(crypto.randomUUID());
    setMsgs([]);
  };

  const openChat = async (id: string) => {
    if (typing || id === chatId) return;
    try {
      setMsgs(await loadChat(id));
      setChatId(id);
    } catch {
      setNotice("Couldn't open that chat.");
    }
  };

  const removeChat = async (id: string) => {
    if (typing || !confirm("Delete this chat?")) return;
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

  const send = async (t: string) => {
    const v = t.trim();
    if (!v || typing) return;
    const history: Msg[] = [...msgs, { role: "user", text: v }];
    setMsgs(history);
    setText("");
    setTyping(true);
    setNotice("");
    await persist(chatId, history); // save the user's message before the model answers
    try {
      const res = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || "Request failed");
      }
      // Flashcard and quiz agents reply with JSON: save the result to Firestore and show it in the chat.
      if (res.headers.get("content-type")?.includes("application/json")) {
        const data = await res.json();
        let note = "";
        try {
          if (data.type === "guide") {
            await saveGuide(data.guide);
            note = "\n\nSaved to your Study Guides page.";
          } else if (data.type === "quiz") {
            await saveQuiz(data.quiz);
            note = "\n\nSaved to your Practice Quizzes page.";
          } else {
            await saveSet(data.set);
            note = "\n\nSaved to your Flashcards page.";
          }
        } catch (e) {
          note = `\n\n(Couldn't save it: ${(e as Error).message})`;
        }
        const reply: Msg = { role: "ai", text: data.text + note };
        setMsgs((m) => [...m, reply]);
        setTyping(false);
        await persist(chatId, [...history, reply]);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let reply = "";
      let started = false;
      const finish = async () => { if (reply) await persist(chatId, [...history, { role: "ai", text: reply }]); };
      for (; ;) {
        const { done, value } = await reader.read();
        if (done) break;
        reply += decoder.decode(value, { stream: true });
        const snapshot = reply;
        const first = !started;
        started = true;
        setTyping(false);
        // First chunk adds the AI bubble; later chunks update it in place.
        setMsgs((m) => (first ? [...m, { role: "ai", text: snapshot }] : [...m.slice(0, -1), { role: "ai", text: snapshot }]));
      }
      await finish();
    } catch (e) {
      console.error(e);
      const detail = e instanceof Error ? e.message : "";
      setMsgs((m) => [...m, { role: "ai", text: `Sorry — I couldn't get a response. ${detail}`.trim() }]);
    } finally {
      setTyping(false);
      void refreshChats();
    }
  };

  const empty = msgs.length === 0 && !typing;

  const composer = (big: boolean) => (
    <form onSubmit={(e) => { e.preventDefault(); send(text); }} className={`flex w-full items-center gap-2 ${big ? "max-w-xl" : ""}`}>
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={big ? "Ask anything about your study materials…" : "Type a message…"}
        aria-label="Message"
        className={`min-w-0 flex-1 border-2 border-ink bg-white outline-none focus:shadow-[3px_3px_0_var(--color-indigo)] ${big ? "rounded-2xl px-5 py-4 text-lg shadow-[4px_4px_0_var(--color-ink)]" : "rounded-xl px-4 py-2.5 text-sm"}`}
      />
      <button type="submit" disabled={!text.trim() || typing} aria-label="Send" className={`grid cursor-pointer place-items-center rounded-xl border-2 border-ink bg-indigo text-white transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 ${big ? "size-14 text-xl" : "size-11"}`}><FiSend /></button>
    </form>
  );

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      <div className="mx-auto max-w-5xl space-y-6">
        <PageHeader title="AI Tutor" subtitle="Ask anything about your study materials." />

        {notice && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{notice}</p>}

        <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
          <aside className="flex max-h-60 flex-col rounded-3xl border-2 border-ink bg-white p-3 shadow-[4px_4px_0_var(--color-ink)] md:h-[60vh] md:max-h-none md:min-h-[420px]">
            <button type="button" onClick={newChat} disabled={typing} className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-ink bg-indigo py-2 text-sm font-bold text-white transition hover:-translate-y-0.5 disabled:opacity-50">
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
            <div className="flex h-[60vh] min-h-[420px] flex-col overflow-hidden rounded-3xl border-2 border-ink bg-white shadow-[8px_8px_0_var(--color-ink)]">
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
                        <p className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-sm border-2 border-ink bg-lemon px-4 py-2.5 text-sm leading-relaxed">{m.text}</p>
                      ) : (
                        <div className="max-w-[85%] rounded-2xl rounded-bl-sm border-2 border-ink bg-paper px-4 py-2.5 text-sm"><Markdown>{m.text}</Markdown></div>
                      )}
                      </div>
                    ))}
                    {typing && (
                      <div className="flex gap-1.5 pl-2" aria-label="Tutor is typing">
                        {[0, 1, 2].map((d) => <span key={d} className="animate-floaty size-2 rounded-full bg-ink/60" style={{ animationDelay: `${d * 150}ms`, animationDuration: "1s" }} />)}
                      </div>
                    )}
                    {!typing && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {followUps.map((s) => (
                          <button key={s} type="button" onClick={() => send(s)} className="cursor-pointer rounded-full border-2 border-ink bg-white px-3.5 py-1.5 text-xs font-bold transition hover:-translate-y-0.5 hover:bg-mint">{s}</button>
                        ))}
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
