"use client";

import { useEffect, useState } from "react";
import { useConfirm } from "@/components/ConfirmModal";
import { FiArrowLeft, FiArrowRight, FiFolder, FiFolderPlus, FiLayers, FiRepeat, FiSend, FiTrash2, FiX } from "react-icons/fi";
import { api, apiError } from "@/lib/api";
import { createFolder, deleteFolder, deleteSet, listFolders, listSets, moveSet, saveSet, type FlashSet, type Folder } from "@/lib/flashcards";
import FilePicker from "@/components/FilePicker";
import PageHeader from "@/components/PageHeader";
import SpinningStar from "@/components/SpinningStar";
import { Reveal } from "../../components/motion";

const tones = ["bg-coral/70", "bg-sky", "bg-lemon", "bg-mint"];

export default function FlashcardsPage() {
  const [ask, confirmModal] = useConfirm();
  const [sets, setSets] = useState<FlashSet[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [view, setView] = useState<"all" | "unfiled" | string>("all"); // "all", "unfiled", or a folder id
  const [newFolder, setNewFolder] = useState<string | null>(null); // null = not creating
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [picked, setPicked] = useState<string[]>([]); // empty = use all files
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([listSets(), listFolders()])
      .then(([s, f]) => {
        setSets(s);
        setFolders(f);
        // Linked from the planner: /dashboard/flashcards?open=<id> opens that set.
        const id = new URLSearchParams(window.location.search).get("open");
        if (id && s.some((x) => x.id === id)) setOpenId(id);
      })
      .catch((e) => setError(`Couldn't load your sets: ${e.message}`))
      .finally(() => setLoading(false));
  }, []);

  const remove = async (id: string) => {
    if (!(await ask("Delete this flashcard set?"))) return;
    try {
      await deleteSet(id);
      setSets((s) => s.filter((x) => x.id !== id));
    } catch (e) {
      setError(`Couldn't delete: ${(e as Error).message}`);
    }
  };

  const addFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = (newFolder ?? "").trim();
    if (!name) return setNewFolder(null);
    try {
      const f = await createFolder(name);
      setFolders((x) => [...x, f]);
      setView(f.id);
      setNewFolder(null);
    } catch (err) {
      setError(`Couldn't create folder: ${(err as Error).message}`);
    }
  };

  const removeFolder = async (f: Folder) => {
    if (!(await ask(`Delete the folder "${f.name}"? Its sets are kept and moved to Unfiled.`))) return;
    try {
      await deleteFolder(f.id, sets.filter((s) => s.folderId === f.id).map((s) => s.id));
      setFolders((x) => x.filter((y) => y.id !== f.id));
      setSets((x) => x.map((s) => (s.folderId === f.id ? { ...s, folderId: undefined } : s)));
      setView("all");
    } catch (err) {
      setError(`Couldn't delete folder: ${(err as Error).message}`);
    }
  };

  const move = async (setId: string, folderId: string) => {
    try {
      await moveSet(setId, folderId || null);
      setSets((x) => x.map((s) => (s.id === setId ? { ...s, folderId: folderId || undefined } : s)));
    } catch (err) {
      setError(`Couldn't move set: ${(err as Error).message}`);
    }
  };

  const activeFolder = folders.find((f) => f.id === view);
  const visible = sets.filter((s) => (view === "all" ? true : view === "unfiled" ? !s.folderId : s.folderId === view));

  const open = sets.find((s) => s.id === openId) ?? null;

  const openSet = (id: string) => {
    setOpenId(id);
    setI(0);
    setShown(false);
  };
  const go = (d: number) => {
    if (!open) return;
    setI((x) => (x + d + open.cards.length) % open.cards.length);
    setShown(false);
  };
  const generate = async (e: React.FormEvent) => {
    e.preventDefault();
    const request = prompt.trim();
    if (!request || generating) return;
    setGenerating(true);
    setError("");
    try {
      // The flashcard agent (Ollama + your uploaded materials) writes the set.
      const { data } = await api.post("/flashcards", { prompt: request, materialIds: picked }, { timeout: 120000 });
      const saved = await saveSet(data.set, activeFolder?.id); // persist to Firestore, into the open folder
      setSets((s) => [saved, ...s]);
      setPrompt("");
    } catch (err) {
      setError(err instanceof Error && !("response" in err) ? err.message : apiError(err, "Couldn't generate flashcards."));
    } finally {
      setGenerating(false);
    }
  };

  const askAgent = (
    <div className="space-y-3">
    <form onSubmit={generate} className="flex gap-2 rounded-2xl border-2 border-ink bg-white p-2 shadow-[4px_4px_0_var(--color-ink)]">
      <input
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder={activeFolder ? `New set in “${activeFolder.name}”, e.g. “integration by parts”` : "Ask the agent to make a flashcard set, e.g. “integration by parts”"}
        aria-label="Flashcard generation prompt"
        className="min-w-0 flex-1 bg-transparent px-3 py-2 outline-none placeholder:text-ink/40"
      />
      <button type="submit" disabled={!prompt.trim() || generating} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-indigo px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
        {generating ? <><SpinningStar className="text-lemon" />Generating…</> : <>Generate <FiSend aria-hidden /></>}
      </button>
    </form>
    <FilePicker value={picked} onChange={setPicked} />
    </div>
  );

  // Set view: study the selected set.
  if (open) {
    const card = open.cards[i];
    return (
      <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      {confirmModal}
        <div className="mx-auto max-w-3xl space-y-6">
          <button type="button" onClick={() => setOpenId(null)} className="inline-flex cursor-pointer items-center gap-2 font-mono text-xs font-bold uppercase text-indigo hover:underline">
            <FiArrowLeft /> All flashcard sets
          </button>
          <PageHeader title={open.title} subtitle={`${open.cards.length} cards`} />

          <Reveal variant="scale" delay={100}>
            <div className="relative flex min-h-80 flex-col items-center justify-center rounded-3xl border-2 border-ink bg-white p-8 text-center shadow-[8px_8px_0_var(--color-ink)]">
              <span className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-lemon px-4 py-1 font-mono text-xs font-bold">
                {i + 1} / {open.cards.length}
              </span>
              <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-ink/50">{shown ? "Answer" : "Question"}</p>
              <p key={`${i}-${shown}`} className="mt-4 max-w-md font-serif text-2xl font-black leading-snug md:text-3xl">
                {shown ? card.a : card.q}
              </p>
              {shown && card.source && <p className="mt-4 font-mono text-[11px] text-ink/50">Source: {card.source}</p>}
            </div>
          </Reveal>

          <Reveal variant="up" delay={200}>
            <button type="button" onClick={() => setShown((s) => !s)} className="w-full cursor-pointer rounded-2xl border-2 border-ink bg-indigo py-3.5 font-bold text-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[4px_7px_0_var(--color-ink)]">
              {shown ? "Hide answer" : "Show answer"}
            </button>
            <div className="mt-5 flex items-center justify-between">
              <button type="button" onClick={() => go(-1)} aria-label="Previous card" className="grid size-12 cursor-pointer place-items-center rounded-full border-2 border-ink bg-white shadow-[3px_3px_0_var(--color-ink)] transition hover:-translate-y-0.5"><FiArrowLeft /></button>
              <button type="button" onClick={() => setShown((s) => !s)} className="flex cursor-pointer items-center gap-2 font-mono text-xs font-bold uppercase"><FiRepeat /> Flip</button>
              <button type="button" onClick={() => go(1)} aria-label="Next card" className="grid size-12 cursor-pointer place-items-center rounded-full border-2 border-ink bg-white shadow-[3px_3px_0_var(--color-ink)] transition hover:-translate-y-0.5"><FiArrowRight /></button>
            </div>
          </Reveal>
        </div>
      </main>
    );
  }

  // List view: all sets + ask the agent for a new one.
  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      {confirmModal}
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader title="Flashcards" subtitle="Pick a set to study, or ask the agent to make a new one." />

        <Reveal variant="up" delay={100}>{askAgent}</Reveal>
        {error && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{error}</p>}

        {/* Folders */}
        <div className="flex flex-wrap items-center gap-2">
          {[{ id: "all", name: "All" }, { id: "unfiled", name: "Unfiled" }, ...folders].map((f) => (
            <button key={f.id} type="button" onClick={() => setView(f.id)} aria-pressed={view === f.id} className={`flex cursor-pointer items-center gap-1.5 rounded-full border-2 border-ink px-3.5 py-1.5 text-xs font-bold transition hover:-translate-y-0.5 ${view === f.id ? "bg-lemon shadow-[2px_2px_0_var(--color-ink)]" : "bg-white"}`}>
              {f.id !== "all" && f.id !== "unfiled" && <FiFolder aria-hidden />}
              {f.name}
            </button>
          ))}
          {newFolder === null ? (
            <button type="button" onClick={() => setNewFolder("")} className="flex cursor-pointer items-center gap-1.5 rounded-full border-2 border-dashed border-ink px-3.5 py-1.5 text-xs font-bold hover:bg-white"><FiFolderPlus aria-hidden /> New folder</button>
          ) : (
            <form onSubmit={addFolder} className="flex items-center gap-1 rounded-full border-2 border-ink bg-white py-1 pl-3 pr-1">
              <input autoFocus value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="Folder name" aria-label="Folder name" maxLength={40} className="w-32 bg-transparent text-xs font-bold outline-none" />
              <button type="submit" className="cursor-pointer rounded-full bg-indigo px-2.5 py-1 text-xs font-bold text-white">Add</button>
              <button type="button" onClick={() => setNewFolder(null)} aria-label="Cancel" className="cursor-pointer rounded-full p-1.5 hover:bg-ink/10"><FiX /></button>
            </form>
          )}
        </div>
        {activeFolder && (
          <div className="flex items-center justify-between rounded-xl bg-ink/5 px-4 py-2 text-sm">
            <span className="flex items-center gap-2 font-bold"><FiFolder aria-hidden /> {activeFolder.name} <span className="font-mono text-xs font-normal text-ink/55">· {visible.length} set{visible.length === 1 ? "" : "s"}</span></span>
            <button type="button" onClick={() => removeFolder(activeFolder)} className="flex cursor-pointer items-center gap-1.5 font-mono text-xs font-bold uppercase text-coral hover:underline"><FiTrash2 aria-hidden /> Delete folder</button>
          </div>
        )}

        {loading ? (
          <p className="font-mono text-xs text-ink/55">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-ink/60">
            {sets.length === 0 ? "No flashcard sets yet — ask the agent to make one from your materials." : "No sets here yet. Generate one, or move a set into this view."}
          </p>
        ) : (
          <ul className="space-y-3">
            {visible.map((s, n) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-ink bg-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5">
                <button type="button" onClick={() => openSet(s.id)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 p-4 text-left">
                  <span className={`grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink ${tones[n % tones.length]}`}><FiLayers /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{s.title}</span>
                    <span className="font-mono text-[11px] text-ink/55">{s.cards.length} cards</span>
                  </span>
                  <FiArrowRight aria-hidden />
                </button>
                <select value={s.folderId ?? ""} onChange={(e) => move(s.id, e.target.value)} aria-label={`Folder for ${s.title}`} className="max-w-36 cursor-pointer rounded-lg border-2 border-ink bg-paper px-2 py-1.5 text-xs font-bold">
                  <option value="">Unfiled</option>
                  {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
                <button type="button" onClick={() => remove(s.id)} aria-label={`Delete ${s.title}`} className="mr-3 cursor-pointer rounded-lg p-2 hover:bg-coral/30"><FiTrash2 /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
