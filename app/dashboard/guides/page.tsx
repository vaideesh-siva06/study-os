"use client";

import { useEffect, useRef, useState } from "react";
import { useConfirm } from "@/components/ConfirmModal";
import { FiArrowLeft, FiArrowRight, FiBookOpen, FiCheck, FiZap, FiEdit2, FiEdit3, FiFolder, FiFolderPlus, FiSend, FiTrash2, FiX } from "react-icons/fi";
import { api, apiError } from "@/lib/api";
import { editGuideWithAI } from "@/lib/gemini";
import {
  addAnnotation, applyReanchor, createGuideFolder, deleteAnnotation, deleteGuide, deleteGuideFolder, listAnnotations, listGuideFolders, listGuides, moveGuide, parseGuide, reanchorAnnotations, renameGuide, saveGuide, updateAnnotationNote, updateGuideContent,
  type Annotation, type GuideFolder, type SavedGuide,
} from "@/lib/guides";
import FilePicker from "@/components/FilePicker";
import RenameInput from "@/components/RenameInput";
import PageHeader from "@/components/PageHeader";
import SpinningStar from "@/components/SpinningStar";
import { Reveal } from "../../components/motion";

const tones = ["bg-coral/70", "bg-sky", "bg-lemon", "bg-mint"];

export default function GuidesPage() {
  const [ask, confirmModal] = useConfirm();
  const [guides, setGuides] = useState<SavedGuide[]>([]);
  const [folders, setFolders] = useState<GuideFolder[]>([]);
  const [view, setView] = useState<"all" | "unfiled" | string>("all"); // "all", "unfiled", or a folder id
  const [newFolder, setNewFolder] = useState<string | null>(null); // null = not creating
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<string[]>([]); // empty = use all files
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    Promise.all([listGuides(), listGuideFolders()])
      .then(([list, f]) => {
        setGuides(list);
        setFolders(f);
        // Linked from the planner: /dashboard/guides?open=<id> opens that guide.
        const id = new URLSearchParams(window.location.search).get("open");
        if (id && list.some((g) => g.id === id)) setOpenId(id);
      })
      .catch((e) => setError(`Couldn't load your study guides: ${e.message}`))
      .finally(() => setLoading(false));
  }, []);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const open = guides.find((g) => g.id === openId) ?? null;

  const remove = async (id: string) => {
    if (!(await ask("Delete this study guide?"))) return;
    try {
      await deleteGuide(id);
      setGuides((g) => g.filter((x) => x.id !== id));
      if (id === openId) setOpenId(null);
    } catch (e) {
      setError(`Couldn't delete: ${(e as Error).message}`);
    }
  };

  const rename = async (id: string, title: string) => {
    setRenamingId(null);
    try {
      await renameGuide(id, title);
      setGuides((g) => g.map((x) => (x.id === id ? { ...x, title } : x)));
    } catch (e) {
      setError(`Couldn't rename: ${(e as Error).message}`);
    }
  };

  const addFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = (newFolder ?? "").trim();
    if (!name) return setNewFolder(null);
    try {
      const f = await createGuideFolder(name);
      setFolders((x) => [...x, f]);
      setView(f.id);
      setNewFolder(null);
    } catch (err) {
      setError(`Couldn't create folder: ${(err as Error).message}`);
    }
  };

  const removeFolder = async (f: GuideFolder) => {
    if (!(await ask(`Delete the folder "${f.name}"? Its guides are kept and moved to Unfiled.`))) return;
    try {
      await deleteGuideFolder(f.id, guides.filter((g) => g.folderId === f.id).map((g) => g.id));
      setFolders((x) => x.filter((y) => y.id !== f.id));
      setGuides((x) => x.map((g) => (g.folderId === f.id ? { ...g, folderId: undefined } : g)));
      setView("all");
    } catch (err) {
      setError(`Couldn't delete folder: ${(err as Error).message}`);
    }
  };

  const move = async (guideId: string, folderId: string) => {
    try {
      await moveGuide(guideId, folderId || null);
      setGuides((x) => x.map((g) => (g.id === guideId ? { ...g, folderId: folderId || undefined } : g)));
    } catch (err) {
      setError(`Couldn't move guide: ${(err as Error).message}`);
    }
  };

  const activeFolder = folders.find((f) => f.id === view);
  const visible = guides.filter((g) => (view === "all" ? true : view === "unfiled" ? !g.folderId : g.folderId === view));

  const generate = async (e: React.FormEvent) => {
    e.preventDefault();
    const request = prompt.trim();
    if (!request || generating) return;
    setGenerating(true);
    setError("");
    setCreated(null);
    try {
      // The study guide agent (Ollama + your uploaded materials) writes the guide.
      const { data } = await api.post("/guides", { prompt: request, materialIds: picked }, { timeout: 900000 });
      const saved = await saveGuide(data.guide, activeFolder?.id); // persist to Firestore, into the open folder
      setGuides((g) => [saved, ...g]);
      setPrompt("");
      setCreated({ id: saved.id, title: saved.title }); // don't open it; let the user decide
    } catch (err) {
      setError(err instanceof Error && !("response" in err) ? err.message : apiError(err, "Couldn't generate a study guide."));
    } finally {
      setGenerating(false);
    }
  };

  // Guide view
  if (open) {
    return (
      <>
        <GuideReader
          key={open.id}
          guide={open}
          onBack={() => setOpenId(null)}
          onDelete={() => remove(open.id)}
          onContentSaved={(content) => setGuides((g) => g.map((x) => (x.id === open.id ? { ...x, content } : x)))}
        />
        {confirmModal}
      </>
    );
  }

  // List view
  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      {confirmModal}
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader title="Study Guides" subtitle="Open a guide, or ask the agent to write one from your materials." />

        <Reveal variant="up" delay={100}>
          <div className="space-y-3">
          <form onSubmit={generate} className="flex gap-2 rounded-2xl border-2 border-ink bg-white p-2 shadow-[4px_4px_0_var(--color-ink)]">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={activeFolder ? `New guide in “${activeFolder.name}”, e.g. “midterm review of my lecture notes”` : "Ask the agent for a study guide, e.g. “midterm review of my lecture notes”"}
              aria-label="Study guide prompt"
              className="min-w-0 flex-1 bg-transparent px-3 py-2 outline-none placeholder:text-ink/40"
            />
            <button type="submit" disabled={!prompt.trim() || generating} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-indigo px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
              {generating ? <><SpinningStar className="text-lemon" />Writing…</> : <>Create <FiSend aria-hidden /></>}
            </button>
          </form>

          <FilePicker value={picked} onChange={setPicked} />
          </div>
        </Reveal>

        {error && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{error}</p>}
        {created && (
          <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink bg-mint/60 px-4 py-2 text-sm font-medium">
            <span>Study guide created: <strong>{created.title}</strong></span>
            <span className="flex gap-3">
              <button type="button" onClick={() => { setOpenId(created.id); setCreated(null); }} className="cursor-pointer font-bold text-indigo hover:underline">Open it</button>
              <button type="button" onClick={() => setCreated(null)} aria-label="Dismiss" className="cursor-pointer"><FiX /></button>
            </span>
          </p>
        )}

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
            <span className="flex items-center gap-2 font-bold"><FiFolder aria-hidden /> {activeFolder.name} <span className="font-mono text-xs font-normal text-ink/55">· {visible.length} guide{visible.length === 1 ? "" : "s"}</span></span>
            <button type="button" onClick={() => removeFolder(activeFolder)} className="flex cursor-pointer items-center gap-1.5 font-mono text-xs font-bold uppercase text-coral hover:underline"><FiTrash2 aria-hidden /> Delete folder</button>
          </div>
        )}

        {loading ? (
          <p className="font-mono text-xs text-ink/55">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-ink/60">
            {guides.length === 0 ? "No study guides yet — ask the agent to write one from your materials." : "No guides here yet. Create one, or move a guide into this view."}
          </p>
        ) : (
          <ul className="space-y-3">
            {visible.map((g, n) => (
              <li key={g.id} className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-ink bg-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5">
                {renamingId === g.id ? (
                  <RenameInput initial={g.title} label={`New title for ${g.title}`} onSave={(t) => rename(g.id, t)} onCancel={() => setRenamingId(null)} />
                ) : (
                <button type="button" onClick={() => setOpenId(g.id)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 p-4 text-left">
                  <span className={`grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink ${tones[n % tones.length]}`}><FiBookOpen /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{g.title}</span>
                    <span className="font-mono text-[11px] text-ink/55">{g.sources.length ? g.sources.join(", ") : "Study guide"}</span>
                  </span>
                  <FiArrowRight aria-hidden />
                </button>
                )}
                <button type="button" onClick={() => setRenamingId(g.id)} aria-label={`Rename ${g.title}`} className="cursor-pointer rounded-lg p-2 hover:bg-lemon/50"><FiEdit2 /></button>
                <select value={g.folderId ?? ""} onChange={(e) => move(g.id, e.target.value)} aria-label={`Folder for ${g.title}`} className="max-w-36 cursor-pointer rounded-lg border-2 border-ink bg-paper px-2 py-1.5 text-xs font-bold">
                  <option value="">Unfiled</option>
                  {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
                <button type="button" onClick={() => remove(g.id)} aria-label={`Delete ${g.title}`} className="mr-3 cursor-pointer rounded-lg p-2 hover:bg-coral/30"><FiTrash2 /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

// ── Reader with highlights + notes ────────────────────────────────────────────
type Draft =
  | { kind: "new"; block: number; start: number; end: number; text: string; top: number; left: number }
  | { kind: "edit"; id: string; top: number; left: number };

/** Character offset of (node, offset) from the start of the block element's text. */
function offsetIn(blockEl: Element, node: Node, offset: number) {
  const r = document.createRange();
  r.selectNodeContents(blockEl);
  r.setEnd(node, offset);
  return r.toString().length;
}

/** A fenced code block inside a guide (read-only; edit it from "Edit guide"). */
function CodeView({ code, lang, fresh }: { code: string; lang?: string; fresh?: boolean }) {
  return (
    <figure className={`mt-3 overflow-hidden rounded-xl border-2 border-ink ${fresh ? "ring-4 ring-mint/70" : ""}`}>
      {lang && <figcaption className="border-b-2 border-ink bg-lemon px-3 py-1 font-mono text-[11px] font-bold uppercase">{lang}</figcaption>}
      <pre className="overflow-x-auto bg-ink p-4 font-mono text-xs leading-relaxed text-paper"><code>{code}</code></pre>
    </figure>
  );
}

/** t.slice(a, b) of a block, with its **bold** ranges rendered as <strong>. */
function spans(block: { text: string; bold?: [number, number][] }, a: number, b: number): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let pos = a;
  for (const [s, e] of block.bold ?? []) {
    const bs = Math.max(s, a), be = Math.min(e, b);
    if (be <= bs) continue;
    if (bs > pos) out.push(block.text.slice(pos, bs));
    out.push(<strong key={`b${bs}`} className="font-black">{block.text.slice(bs, be)}</strong>);
    pos = be;
  }
  if (pos < b) out.push(block.text.slice(pos, b));
  return out;
}

function GuideReader({ guide, onBack, onDelete, onContentSaved }: { guide: SavedGuide; onBack: () => void; onDelete: () => void; onContentSaved: (content: string) => void }) {
  const [ask, confirmModal] = useConfirm();
  const blocks = parseGuide(guide.content);
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState<Annotation[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [hover, setHover] = useState<{ id: string; top: number; left: number } | null>(null); // note tooltip
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listAnnotations(guide.id)
      .then(setNotes)
      .catch((e) => setMsg(`Couldn't load your notes: ${e.message}`));
  }, [guide.id]);

  const place = (rect: DOMRect) => {
    const c = wrap.current!.getBoundingClientRect();
    return { top: rect.bottom - c.top + 8, left: Math.max(0, Math.min(rect.left - c.left, c.width - 300)) };
  };

  // After the user selects text inside one paragraph/bullet, offer to highlight it.
  const onSelect = () => {
    setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      const el = (range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest("[data-block]");
      if (!el || !wrap.current?.contains(el)) return;
      const block = Number(el.getAttribute("data-block"));
      const start = offsetIn(el, range.startContainer, range.startOffset);
      const end = offsetIn(el, range.endContainer, range.endOffset);
      const quote = blocks[block].text.slice(start, end);
      if (!quote.trim()) return;
      if (notes.some((n) => n.block === block && start < n.end && end > n.start)) {
        setMsg("That overlaps an existing highlight. Click the highlight to edit it.");
        return;
      }
      setMsg("");
      setText("");
      setDraft({ kind: "new", block, start, end, text: quote, ...place(range.getBoundingClientRect()) });
    }, 0);
  };

  const openEdit = (id: string, el?: Element | null) => {
    const target = el ?? wrap.current?.querySelector(`[data-ann="${id}"]`);
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    setText(notes.find((n) => n.id === id)?.note ?? "");
    setMsg("");
    setDraft({ kind: "edit", id, ...place(target.getBoundingClientRect()) });
  };

  const close = () => {
    setDraft(null);
    window.getSelection()?.removeAllRanges();
  };

  const save = async () => {
    if (!draft) return;
    try {
      if (draft.kind === "new") {
        const a = await addAnnotation(guide.id, { block: draft.block, start: draft.start, end: draft.end, text: draft.text, note: text.trim() });
        setNotes((n) => [...n, a]);
      } else {
        await updateAnnotationNote(guide.id, draft.id, text.trim());
        setNotes((n) => n.map((x) => (x.id === draft.id ? { ...x, note: text.trim() } : x)));
      }
      close();
    } catch (e) {
      setMsg(`Couldn't save: ${(e as Error).message}`);
    }
  };

  const removeNote = async () => {
    if (draft?.kind !== "edit") return;
    try {
      await deleteAnnotation(guide.id, draft.id);
      setNotes((n) => n.filter((x) => x.id !== draft.id));
      close();
    } catch (e) {
      setMsg(`Couldn't delete: ${(e as Error).message}`);
    }
  };

  // ── AI editing: the model proposes a full revision; nothing changes until the student accepts it ──
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [proposal, setProposal] = useState<{ content: string; model: string; instruction: string } | null>(null);

  const askAi = async (e: React.FormEvent) => {
    e.preventDefault();
    const instruction = aiText.trim();
    if (!instruction || aiBusy) return;
    setAiBusy(true);
    setMsg("");
    try {
      const r = await editGuideWithAI(guide, instruction);
      if (r.content.trim() === guide.content.trim()) setMsg("The AI didn't change anything. Try rephrasing what you want.");
      else setProposal({ ...r, instruction });
    } catch (err) {
      setMsg((err as Error).message || "Couldn't edit the guide.");
    } finally {
      setAiBusy(false);
    }
  };

  const proposalBlocks = proposal ? parseGuide(proposal.content) : [];
  const sig = (b: { text: string; bold?: [number, number][] }) => b.text + "|" + JSON.stringify(b.bold ?? []);
  const oldSet = new Set(blocks.map(sig));
  const newSet = new Set(proposalBlocks.map(sig));
  const added = proposalBlocks.filter((b) => !oldSet.has(sig(b))).length;
  const removedCount = blocks.filter((b) => !newSet.has(sig(b))).length;

  const startEdit = () => {
    close();
    setHover(null);
    setMsg("");
    setDraftText(guide.content);
    setEditing(true);
  };

  /** Saves the manual edit, re-attaching highlights to their text (and asking first if some would be lost). */
  const saveEdit = async () => commit(draftText, () => setEditing(false));

  /** Writes new guide text (from the manual editor or an accepted AI edit) and re-attaches highlights. */
  const commit = async (text: string, done: () => void) => {
    const content = text.replace(/\r/g, "").trim();
    if (!content) return setMsg("A study guide can't be empty.");
    if (content === guide.content.trim()) return done();
    const { kept, removed } = reanchorAnnotations(notes, parseGuide(content));
    if (removed.length && !(await ask(`${removed.length} highlight${removed.length === 1 ? "" : "s"} (and ${removed.length === 1 ? "its note" : "their notes"}) will be removed because the highlighted text changed. Save anyway?`))) return;
    setSaving(true);
    try {
      await updateGuideContent(guide.id, content);
      await applyReanchor(guide.id, notes, kept, removed);
      setNotes(kept);
      onContentSaved(content);
      done();
      setMsg("");
    } catch (e) {
      setMsg(`Couldn't save your edits: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const ordered = [...notes].sort((a, b) => a.block - b.block || a.start - b.start);

  // Render one block's text with its highlights as <mark>s.
  const renderText = (i: number) => {
    const t = blocks[i].text;
    const marks = ordered.filter((n) => n.block === i);
    const out: React.ReactNode[] = [];
    let pos = 0;
    marks.forEach((m) => {
      if (m.start < pos) return; // ignore any overlapping leftovers
      if (m.start > pos) out.push(...spans(blocks[i], pos, m.start));
      out.push(
        <mark
          key={m.id}
          data-ann={m.id}
          onClick={(e) => { e.stopPropagation(); setHover(null); openEdit(m.id, e.currentTarget); }}
          onMouseEnter={(e) => {
            if (!m.note) return;
            const r = e.currentTarget.getBoundingClientRect();
            const c = wrap.current!.getBoundingClientRect();
            // Show just above the highlight, kept inside the guide's width.
            setHover({ id: m.id, top: r.top - c.top - 8, left: Math.max(0, Math.min(r.left - c.left, c.width - 280)) });
          }}
          onMouseLeave={() => setHover(null)}
          className={`cursor-pointer rounded-sm bg-lemon px-0.5 text-ink ${m.note ? "border-b-2 border-dotted border-indigo" : ""}`}
        >
          {spans(blocks[i], m.start, m.end)}
        </mark>,
      );
      pos = m.end;
    });
    if (pos < t.length) out.push(...spans(blocks[i], pos, t.length));
    return out;
  };

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between">
          <button type="button" onClick={onBack} className="inline-flex cursor-pointer items-center gap-2 font-mono text-xs font-bold uppercase text-indigo hover:underline">
            <FiArrowLeft /> All study guides
          </button>
          <div className="flex items-center gap-4">
            {!editing && <button type="button" onClick={startEdit} className="flex cursor-pointer items-center gap-1.5 font-mono text-xs font-bold uppercase text-indigo hover:underline"><FiEdit2 aria-hidden /> Edit guide</button>}
            <button type="button" onClick={onDelete} className="flex cursor-pointer items-center gap-1.5 font-mono text-xs font-bold uppercase text-coral hover:underline"><FiTrash2 aria-hidden /> Delete guide</button>
          </div>
        </div>
        {confirmModal}
        <PageHeader title={guide.title} subtitle={guide.sources.length ? `From: ${guide.sources.join(", ")}` : "Study guide"} />
        {editing ? (
          <div className="space-y-3">
            <p className="font-mono text-[11px] text-ink/55">Editing. Start a heading with <code>## </code> and a bullet with <code>- </code>; blank lines separate paragraphs; put code between <code>```python</code> and <code>```</code> lines. Highlights stay attached to text you don&apos;t change.</p>
            {msg && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{msg}</p>}
            <textarea
              autoFocus
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              aria-label="Study guide text"
              spellCheck
              className="min-h-[60vh] w-full resize-y rounded-3xl border-2 border-ink bg-white p-5 font-mono text-sm leading-relaxed shadow-[6px_6px_0_var(--color-ink)] outline-none focus:shadow-[6px_6px_0_var(--color-indigo)]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setEditing(false); setMsg(""); }} disabled={saving} className="cursor-pointer rounded-xl border-2 border-ink bg-white px-4 py-2 text-sm font-bold disabled:opacity-50">Cancel</button>
              <button type="button" onClick={saveEdit} disabled={saving} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-indigo px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"><FiCheck aria-hidden /> {saving ? "Saving…" : "Save changes"}</button>
            </div>
          </div>
        ) : (<>
        <form onSubmit={askAi} className="flex gap-2 rounded-2xl border-2 border-ink bg-white p-2 shadow-[4px_4px_0_var(--color-ink)]">
          <input
            value={aiText}
            onChange={(e) => setAiText(e.target.value)}
            placeholder="Ask AI to edit this guide, e.g. “add a section on recursion” or “make the key terms shorter”"
            aria-label="Instruction for the AI editor"
            disabled={aiBusy || Boolean(proposal)}
            className="min-w-0 flex-1 bg-transparent px-3 py-2 outline-none placeholder:text-ink/40 disabled:opacity-60"
          />
          <button type="submit" disabled={!aiText.trim() || aiBusy || Boolean(proposal)} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-indigo px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {aiBusy ? <><SpinningStar className="text-lemon" />Editing…</> : <>Edit with AI <FiZap aria-hidden /></>}
          </button>
        </form>
        {proposal && (
          <section aria-label="Proposed edit" className="space-y-3 rounded-3xl border-2 border-ink bg-mint/40 p-5 shadow-[6px_6px_0_var(--color-ink)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm"><strong>Proposed edit:</strong> “{proposal.instruction}” <span className="font-mono text-xs text-ink/60">· {added} line{added === 1 ? "" : "s"} added or changed, {removedCount} removed · {proposal.model}</span></p>
              <span className="flex gap-2">
                <button type="button" onClick={() => setProposal(null)} disabled={saving} className="cursor-pointer rounded-xl border-2 border-ink bg-white px-4 py-2 text-sm font-bold">Discard</button>
                <button type="button" disabled={saving} onClick={() => commit(proposal.content, () => { setProposal(null); setAiText(""); })} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-indigo px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><FiCheck aria-hidden /> {saving ? "Saving…" : "Accept"}</button>
              </span>
            </div>
            <article className="rounded-2xl border-2 border-ink bg-white p-5">
              {proposalBlocks.map((b, i) => {
                const fresh = !oldSet.has(sig(b));
                const cls = fresh ? "rounded bg-mint/70 px-1" : "";
                if (b.type === "code") return <CodeView key={i} code={b.text} lang={b.lang} fresh={fresh} />;
                return b.type === "h" ? <h2 key={i} className={`mt-6 font-serif text-xl font-black first:mt-0 ${cls}`}>{spans(b, 0, b.text.length)}</h2>
                  : b.type === "li" ? <p key={i} className="mt-2 flex gap-2 leading-relaxed"><span aria-hidden className="select-none text-indigo">•</span><span className={cls}>{spans(b, 0, b.text.length)}</span></p>
                  : <p key={i} className={`mt-3 leading-relaxed ${cls}`}>{spans(b, 0, b.text.length)}</p>;
              })}
            </article>
            <p className="font-mono text-[11px] text-ink/55">Green lines are new or changed. Nothing is saved until you accept.</p>
          </section>
        )}
        <p className="flex items-center gap-2 font-mono text-[11px] text-ink/55"><FiEdit3 aria-hidden /> Select text in a paragraph or bullet to highlight it and add a note. Click a highlight to edit it.</p>
        {msg && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{msg}</p>}

        <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
          <div ref={wrap} onMouseUp={onSelect} onKeyUp={onSelect} className="relative">
            <article className="rounded-3xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)] md:p-8">
              {blocks.map((b, i) =>
                b.type === "code" ? (
                  <CodeView key={i} code={b.text} lang={b.lang} />
                ) : b.type === "h" ? (
                  <h2 key={i} data-block={i} className="mt-8 font-serif text-2xl font-black first:mt-0">{renderText(i)}</h2>
                ) : b.type === "li" ? (
                  <p key={i} className="mt-2 flex gap-2 leading-relaxed"><span aria-hidden className="select-none text-indigo">•</span><span data-block={i}>{renderText(i)}</span></p>
                ) : (
                  <p key={i} data-block={i} className="mt-3 leading-relaxed">{renderText(i)}</p>
                ),
              )}
            </article>

            {hover && !draft && (
              <div role="tooltip" className="pointer-events-none absolute z-10 w-64 -translate-y-full rounded-xl border-2 border-ink bg-ink px-3 py-2 text-sm leading-snug text-paper shadow-[3px_3px_0_var(--color-indigo)]" style={{ top: hover.top, left: hover.left }}>
                <p className="mb-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-paper/60">Your note</p>
                {notes.find((n) => n.id === hover.id)?.note}
              </div>
            )}

            {draft && (
              <div className="absolute z-20 w-72 rounded-2xl border-2 border-ink bg-white p-3 shadow-[4px_4px_0_var(--color-ink)]" style={{ top: draft.top, left: draft.left }}>
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink/60">{draft.kind === "new" ? "New highlight" : "Highlight"}</p>
                  <button type="button" onClick={close} aria-label="Close" className="cursor-pointer rounded p-1 hover:bg-ink/10"><FiX /></button>
                </div>
                <textarea
                  autoFocus
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Add a note (optional)"
                  aria-label="Note"
                  rows={3}
                  className="mt-2 w-full resize-none rounded-xl border-2 border-ink bg-paper p-2 text-sm outline-none focus:shadow-[3px_3px_0_var(--color-indigo)]"
                />
                <div className="mt-2 flex items-center justify-between">
                  {draft.kind === "edit" ? (
                    <button type="button" onClick={removeNote} className="flex cursor-pointer items-center gap-1 text-xs font-bold text-coral hover:underline"><FiTrash2 aria-hidden /> Remove</button>
                  ) : <span />}
                  <button type="button" onClick={save} className="cursor-pointer rounded-lg border-2 border-ink bg-indigo px-3 py-1.5 text-xs font-bold text-white">{draft.kind === "new" ? "Highlight" : "Save"}</button>
                </div>
              </div>
            )}
          </div>

          <aside className="h-fit rounded-3xl border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)] lg:sticky lg:top-6">
            <h2 className="font-serif text-lg font-black">Your notes</h2>
            {ordered.length === 0 ? (
              <p className="mt-2 text-sm text-ink/55">No highlights yet.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {ordered.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => openEdit(n.id)} className="w-full cursor-pointer rounded-xl border-2 border-ink/20 p-2.5 text-left transition hover:border-ink">
                      <span className="block rounded bg-lemon/70 px-1 text-xs italic">“{n.text.length > 90 ? `${n.text.slice(0, 90)}…` : n.text}”</span>
                      <span className="mt-1.5 block text-sm">{n.note || <span className="text-ink/45">No note</span>}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
        </>)}
      </div>
    </main>
  );
}
