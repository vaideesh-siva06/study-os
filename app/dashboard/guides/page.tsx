"use client";

import { useEffect, useRef, useState } from "react";
import { useConfirm } from "@/components/ConfirmModal";
import { FiArrowLeft, FiArrowRight, FiBookOpen, FiEdit3, FiSend, FiTrash2, FiX } from "react-icons/fi";
import { api, apiError } from "@/lib/api";
import {
  addAnnotation, deleteAnnotation, deleteGuide, listAnnotations, listGuides, parseGuide, saveGuide, updateAnnotationNote,
  type Annotation, type SavedGuide,
} from "@/lib/guides";
import FilePicker from "@/components/FilePicker";
import PageHeader from "@/components/PageHeader";
import SpinningStar from "@/components/SpinningStar";
import { Reveal } from "../../components/motion";

const tones = ["bg-coral/70", "bg-sky", "bg-lemon", "bg-mint"];

export default function GuidesPage() {
  const [ask, confirmModal] = useConfirm();
  const [guides, setGuides] = useState<SavedGuide[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<string[]>([]); // empty = use all files
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    listGuides()
      .then((list) => {
        setGuides(list);
        // Linked from the planner: /dashboard/guides?open=<id> opens that guide.
        const id = new URLSearchParams(window.location.search).get("open");
        if (id && list.some((g) => g.id === id)) setOpenId(id);
      })
      .catch((e) => setError(`Couldn't load your study guides: ${e.message}`))
      .finally(() => setLoading(false));
  }, []);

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
      const saved = await saveGuide(data.guide); // persist to Firestore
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
              placeholder="Ask the agent for a study guide, e.g. “midterm review of my lecture notes”"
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

        {loading ? (
          <p className="font-mono text-xs text-ink/55">Loading…</p>
        ) : guides.length === 0 ? (
          <p className="rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-ink/60">No study guides yet — ask the agent to write one from your materials.</p>
        ) : (
          <ul className="space-y-3">
            {guides.map((g, n) => (
              <li key={g.id} className="flex items-center gap-2 rounded-2xl border-2 border-ink bg-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5">
                <button type="button" onClick={() => setOpenId(g.id)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 p-4 text-left">
                  <span className={`grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink ${tones[n % tones.length]}`}><FiBookOpen /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{g.title}</span>
                    <span className="font-mono text-[11px] text-ink/55">{g.sources.length ? g.sources.join(", ") : "Study guide"}</span>
                  </span>
                  <FiArrowRight aria-hidden />
                </button>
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

function GuideReader({ guide, onBack, onDelete }: { guide: SavedGuide; onBack: () => void; onDelete: () => void }) {
  const blocks = parseGuide(guide.content);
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

  const ordered = [...notes].sort((a, b) => a.block - b.block || a.start - b.start);

  // Render one block's text with its highlights as <mark>s.
  const renderText = (i: number) => {
    const t = blocks[i].text;
    const marks = ordered.filter((n) => n.block === i);
    const out: React.ReactNode[] = [];
    let pos = 0;
    marks.forEach((m) => {
      if (m.start < pos) return; // ignore any overlapping leftovers
      if (m.start > pos) out.push(t.slice(pos, m.start));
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
          {t.slice(m.start, m.end)}
        </mark>,
      );
      pos = m.end;
    });
    if (pos < t.length) out.push(t.slice(pos));
    return out;
  };

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between">
          <button type="button" onClick={onBack} className="inline-flex cursor-pointer items-center gap-2 font-mono text-xs font-bold uppercase text-indigo hover:underline">
            <FiArrowLeft /> All study guides
          </button>
          <button type="button" onClick={onDelete} className="flex cursor-pointer items-center gap-1.5 font-mono text-xs font-bold uppercase text-coral hover:underline"><FiTrash2 aria-hidden /> Delete guide</button>
        </div>
        <PageHeader title={guide.title} subtitle={guide.sources.length ? `From: ${guide.sources.join(", ")}` : "Study guide"} />
        <p className="flex items-center gap-2 font-mono text-[11px] text-ink/55"><FiEdit3 aria-hidden /> Select text in a paragraph or bullet to highlight it and add a note. Click a highlight to edit it.</p>
        {msg && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{msg}</p>}

        <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
          <div ref={wrap} onMouseUp={onSelect} onKeyUp={onSelect} className="relative">
            <article className="rounded-3xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)] md:p-8">
              {blocks.map((b, i) =>
                b.type === "h" ? (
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
      </div>
    </main>
  );
}
