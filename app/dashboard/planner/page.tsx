"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { FiCalendar, FiCheck, FiChevronLeft, FiChevronRight, FiPlus, FiStar, FiTrash2, FiX } from "react-icons/fi";
import { useConfirm } from "@/components/ConfirmModal";
import PageHeader from "@/components/PageHeader";
import { addDays, addEvent, deleteEvent, eventHref, fmtTime, fromKey, KIND_LABEL, KIND_TONE, listEvents, setEventDone, toKey, weekStart, type EventKind, type LinkType, type NewEvent, type PlannerEvent } from "@/lib/planner";
import { listGuides } from "@/lib/guides";
import { listQuizzes, listAttempts, type Attempt } from "@/lib/quizzes";
import { listSets } from "@/lib/flashcards";
import { Reveal, Stagger } from "../../components/motion";

const KINDS = (Object.keys(KIND_LABEL) as EventKind[]).map((value) => ({ value, label: KIND_LABEL[value] }));
const tone = (k: EventKind) => KIND_TONE[k];

const LINK_LABEL: Record<LinkType, string> = { guide: "Study guide", quiz: "Practice quiz", flashcards: "Flashcards" };
const LINK_PREFIX: Record<LinkType, string> = { guide: "Review", quiz: "Take", flashcards: "Practice" };

/** What an event of each type can link to: study sessions and study guides link to guides; practice quizzes and exams link to quizzes. */
const KIND_LINKS: Record<EventKind, LinkType[]> = { study: ["guide"], guide: ["guide"], quiz: ["quiz"], exam: ["quiz"], flashcards: ["flashcards"] };

type Linkable = { type: LinkType; id: string; title: string };

// "Today" depends on the browser's clock, so it is "" while prerendering (nothing date-dependent is rendered then).
const noop = () => () => {};
const useToday = () => useSyncExternalStore(noop, () => toKey(new Date()), () => "");

const input = "w-full rounded-xl border-2 border-ink bg-white px-3 py-2 outline-none focus:bg-lemon/20";

export default function PlannerPage() {
  const router = useRouter();
  const [ask, confirmModal] = useConfirm();
  const today = useToday();
  const [sel, setSel] = useState<string | null>(null);
  const selected = sel ?? today;
  const week = selected ? weekStart(selected) : "";

  const [data, setData] = useState<{ week: string; events: PlannerEvent[] } | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [linkables, setLinkables] = useState<Linkable[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);

  // This week's events (reloaded whenever the week changes).
  useEffect(() => {
    if (!week) return;
    let stale = false;
    listEvents(week, addDays(week, 6))
      .then((events) => !stale && setData({ week, events }))
      .catch((e) => {
        if (stale) return;
        setError(`Couldn't load your planner: ${e.message}`);
        setData({ week, events: [] });
      });
    return () => { stale = true; };
  }, [week]);

  // The guides, quizzes and flashcard sets an event can link to, plus quiz scores for the "last score" badge.
  useEffect(() => {
    Promise.allSettled([listGuides(), listQuizzes(), listSets(), listAttempts()]).then(([g, q, f, a]) => {
      setLinkables([
        ...(g.status === "fulfilled" ? g.value.map((x) => ({ type: "guide" as const, id: x.id, title: x.title })) : []),
        ...(q.status === "fulfilled" ? q.value.map((x) => ({ type: "quiz" as const, id: x.id, title: x.title })) : []),
        ...(f.status === "fulfilled" ? f.value.map((x) => ({ type: "flashcards" as const, id: x.id, title: x.title })) : []),
      ]);
      if (a.status === "fulfilled") setAttempts(a.value);
    });
  }, []);

  const loading = !data || data.week !== week;
  const events = useMemo(() => (data && data.week === week ? data.events : []), [data, week]);
  const days = useMemo(() => (week ? Array.from({ length: 7 }, (_, i) => addDays(week, i)) : []), [week]);
  const list = events.filter((e) => e.date === selected);
  const lastScore = (quizId: string) => attempts.find((a) => a.quizId === quizId);

  const toggleDone = async (e: PlannerEvent) => {
    const done = !e.done;
    setData((d) => d && { ...d, events: d.events.map((x) => (x.id === e.id ? { ...x, done } : x)) });
    try {
      await setEventDone(e.id, done);
    } catch (err) {
      setData((d) => d && { ...d, events: d.events.map((x) => (x.id === e.id ? { ...x, done: !done } : x)) });
      setError(`Couldn't update the event: ${(err as Error).message}`);
    }
  };

  const remove = async (e: PlannerEvent) => {
    if (!(await ask(`Delete "${e.title}"?`))) return;
    try {
      await deleteEvent(e.id);
      setData((d) => d && { ...d, events: d.events.filter((x) => x.id !== e.id) });
    } catch (err) {
      setError(`Couldn't delete the event: ${(err as Error).message}`);
    }
  };

  const created = (e: PlannerEvent) => {
    setAdding(false);
    setError("");
    setSel(e.date);
    // Same week: show it right away. Another week: the week change loads it.
    setData((d) => (d && d.week === weekStart(e.date) ? { ...d, events: [...d.events, e].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start)) } : d));
  };

  const rangeLabel = week
    ? (() => {
        const a = fromKey(week), b = fromKey(addDays(week, 6));
        const m = (d: Date) => d.toLocaleDateString(undefined, { month: "short" });
        return `${m(a)} ${a.getDate()} – ${a.getMonth() === b.getMonth() ? "" : m(b) + " "}${b.getDate()}, ${b.getFullYear()}`;
      })()
    : "";

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader
          title="Study Planner"
          subtitle="Plan your study schedule and stay on track."
          action={
            <button type="button" onClick={() => setAdding(true)} disabled={!today} className="flex cursor-pointer items-center gap-1.5 rounded-xl border-2 border-ink bg-indigo px-4 py-2 text-sm font-bold text-white shadow-[3px_3px_0_var(--color-ink)] transition hover:-translate-y-0.5 disabled:opacity-50">
              <FiPlus /> Add event
            </button>
          }
        />

        {error && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-bold">{error}</p>}

        <Reveal variant="up" delay={100}>
          <div className="rounded-3xl border-2 border-ink bg-white p-3 shadow-[6px_6px_0_var(--color-ink)]">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-mono text-xs font-bold uppercase text-ink/60">{rangeLabel || " "}</span>
              <button type="button" onClick={() => setSel(null)} disabled={!today || selected === today} className="cursor-pointer rounded-lg border-2 border-ink px-3 py-0.5 text-xs font-bold transition hover:bg-lemon disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent">Today</button>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Previous week" onClick={() => selected && setSel(addDays(selected, -7))} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-paper"><FiChevronLeft /></button>
              <div className="grid flex-1 grid-cols-7 gap-1.5">
                {days.map((k) => {
                  const d = fromKey(k);
                  const has = events.some((e) => e.date === k);
                  return (
                    <button key={k} type="button" onClick={() => setSel(k)} aria-pressed={selected === k} className={`cursor-pointer rounded-2xl border-2 py-2 text-center transition ${selected === k ? "border-ink bg-lemon shadow-[3px_3px_0_var(--color-ink)]" : k === today ? "border-indigo hover:border-ink" : "border-transparent hover:border-ink"}`}>
                      <span className="block font-mono text-[10px] font-bold uppercase text-ink/60">{d.toLocaleDateString(undefined, { weekday: "short" })}</span>
                      <span className="block font-serif text-xl font-black">{d.getDate()}</span>
                      <span className={`mx-auto mt-0.5 block size-1.5 rounded-full ${has ? "bg-indigo" : "bg-transparent"}`} />
                    </button>
                  );
                })}
                {!days.length && Array.from({ length: 7 }, (_, i) => <div key={i} className="h-[74px] rounded-2xl bg-paper" />)}
              </div>
              <button type="button" aria-label="Next week" onClick={() => selected && setSel(addDays(selected, 7))} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-paper"><FiChevronRight /></button>
            </div>
          </div>
        </Reveal>

        <div key={selected}>
          {loading ? (
            <p className="rounded-3xl border-2 border-dashed border-ink bg-white p-10 text-center font-bold text-ink/50" role="status">Loading your plan…</p>
          ) : list.length === 0 ? (
            <Reveal variant="scale">
              <div className="rounded-3xl border-2 border-dashed border-ink bg-white p-10 text-center">
                <p className="font-bold text-ink/60">Nothing planned — enjoy the break ✦</p>
                <button type="button" onClick={() => setAdding(true)} className="mt-3 cursor-pointer text-sm font-bold text-indigo hover:underline">Plan something for this day</button>
              </div>
            </Reveal>
          ) : (
            <Stagger step={90} variant="up" className="space-y-3">
              {list.map((e) => {
                const score = e.link?.type === "quiz" ? lastScore(e.link.id) : undefined;
                return (
                  <div key={e.id} className={`flex items-center gap-3 rounded-2xl border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)] ${e.done ? "opacity-60" : ""}`}>
                    <button type="button" role="checkbox" aria-checked={e.done} aria-label={e.done ? "Mark as not done" : "Mark as done"} onClick={() => toggleDone(e)} className={`grid size-6 shrink-0 cursor-pointer place-items-center rounded-full border-2 border-ink transition ${e.done ? "bg-mint" : `${tone(e.kind)} hover:brightness-95`}`}>
                      {e.done && <FiCheck className="size-3.5" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={`truncate font-bold ${e.done ? "line-through" : ""}`}>{e.title}</p>
                      <p className="font-mono text-[11px] text-ink/55">{fmtTime(e.start)} – {fmtTime(e.end)}</p>
                      {e.link && (
                        <p className="mt-0.5 truncate text-xs font-medium text-ink/70">
                          {LINK_LABEL[e.link.type]}: {e.link.title}
                          {score && <span className="ml-2 rounded-md border border-ink bg-lemon px-1.5 py-0.5 font-mono text-[10px] font-bold">last score {score.score}/{score.total}</span>}
                        </p>
                      )}
                    </div>
                    {e.link && !e.done && (
                      <button type="button" onClick={() => router.push(eventHref(e))} className="cursor-pointer rounded-lg border-2 border-ink bg-coral/80 px-4 py-1.5 text-sm font-bold transition hover:-translate-y-0.5">Start</button>
                    )}
                    <button type="button" aria-label={`Delete ${e.title}`} onClick={() => remove(e)} className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-ink/50 hover:bg-coral/30 hover:text-ink"><FiTrash2 /></button>
                  </div>
                );
              })}
            </Stagger>
          )}
        </div>

        <Reveal variant="up" delay={150}>
          <p className="flex items-center gap-3 rounded-2xl border-2 border-ink bg-mint p-4 text-sm font-medium">
            <FiStar className="shrink-0" /> <span><b>Pro tip:</b> Review your weak topics 1 day after studying for better retention!</span>
          </p>
        </Reveal>
      </div>

      {adding && <AddEventModal defaultDate={selected} linkables={linkables} onClose={() => setAdding(false)} onCreated={created} />}
      {confirmModal}
    </main>
  );
}

function AddEventModal({ defaultDate, linkables, onClose, onCreated }: { defaultDate: string; linkables: Linkable[]; onClose: () => void; onCreated: (e: PlannerEvent) => void }) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [start, setStart] = useState("16:00");
  const [end, setEnd] = useState("16:30");
  const [kind, setKind] = useState<EventKind>("study");
  const [link, setLink] = useState(""); // "" or "<type>:<id>"
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const allowed = KIND_LINKS[kind];
  const chosen = linkables.find((l) => `${l.type}:${l.id}` === link);

  const pickLink = (value: string) => {
    setLink(value);
    const l = linkables.find((x) => `${x.type}:${x.id}` === value);
    if (!l) return;
    if (!title.trim()) setTitle(`${LINK_PREFIX[l.type]}: ${l.title}`);
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (saving) return;
    if (!title.trim()) return setError("Give the event a title.");
    if (!date) return setError("Pick a date.");
    if (end <= start) return setError("The end time must be after the start time.");
    setSaving(true);
    setError("");
    try {
      const body: NewEvent = { title: title.trim(), date, start, end, kind, ...(chosen ? { link: { type: chosen.type, id: chosen.id, title: chosen.title } } : {}) };
      onCreated(await addEvent(body));
    } catch (e) {
      setError(`Couldn't save the event: ${(e as Error).message}`);
      setSaving(false);
    }
  };

  const group = (type: LinkType, label: string) => {
    const items = linkables.filter((l) => l.type === type);
    return items.length ? (
      <optgroup label={label}>
        {items.map((l) => <option key={l.id} value={`${l.type}:${l.id}`}>{l.title}</option>)}
      </optgroup>
    ) : null;
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="add-event-title" className="w-full max-w-md space-y-4 rounded-2xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]">
        <div className="flex items-center justify-between">
          <h2 id="add-event-title" className="flex items-center gap-2 text-xl font-bold"><FiCalendar /> New event</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 cursor-pointer place-items-center rounded-lg hover:bg-paper"><FiX /></button>
        </div>

        <label className="block text-sm font-bold">
          Title
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Review integrals" className={`${input} mt-1 font-normal`} />
        </label>

        <div className="grid grid-cols-3 gap-3">
          <label className="col-span-3 block text-sm font-bold sm:col-span-1">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${input} mt-1 font-normal`} />
          </label>
          <label className="block text-sm font-bold">
            Start
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className={`${input} mt-1 font-normal`} />
          </label>
          <label className="block text-sm font-bold">
            End
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={`${input} mt-1 font-normal`} />
          </label>
        </div>

        <label className="block text-sm font-bold">
          Type
          <select value={kind} onChange={(e) => { const k = e.target.value as EventKind; setKind(k); if (chosen && !KIND_LINKS[k].includes(chosen.type)) setLink(""); }} className={`${input} mt-1 font-normal`}>
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </label>

        <label className="block text-sm font-bold">
          Link to something to study (optional)
          <select value={link} onChange={(e) => pickLink(e.target.value)} className={`${input} mt-1 font-normal`}>
            <option value="">No link</option>
            {allowed.includes("guide") && group("guide", "Study guides")}
            {allowed.includes("quiz") && group("quiz", "Practice quizzes")}
            {allowed.includes("flashcards") && group("flashcards", "Flashcard sets")}
          </select>
          {!linkables.some((l) => allowed.includes(l.type)) && <span className="mt-1 block text-xs font-normal text-ink/60">Create a {allowed.map((t) => LINK_LABEL[t].toLowerCase()).join(" or ")} first and it will show up here.</span>}
        </label>

        {error && <p role="alert" className="rounded-lg border-2 border-ink bg-coral/30 px-3 py-2 text-sm font-bold">{error}</p>}

        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} className="cursor-pointer rounded-xl border-2 border-ink bg-white px-4 py-2 text-sm font-bold transition hover:-translate-y-0.5">Cancel</button>
          <button type="submit" disabled={saving} className="cursor-pointer rounded-xl border-2 border-ink bg-indigo px-4 py-2 text-sm font-bold text-white shadow-[3px_3px_0_var(--color-ink)] transition hover:-translate-y-0.5 disabled:opacity-60">{saving ? "Saving…" : "Add event"}</button>
        </div>
      </form>
    </div>
  );
}
