import { addDoc, collection, deleteDoc, doc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";

/**
 * Planner events live in Firestore at users/{uid}/plannerEvents/{eventId} (see firestore.rules).
 * `date` is a local calendar day ("YYYY-MM-DD") and `start`/`end` are 24h "HH:MM", so a week is a simple string range query.
 * An event can be linked to a study guide, practice quiz or flashcard set the student needs to work through.
 */
export type EventKind = "study" | "quiz" | "guide" | "flashcards" | "exam";
export type LinkType = "guide" | "quiz" | "flashcards";
export type PlannerEvent = {
  id: string;
  title: string;
  date: string;
  start: string;
  end: string;
  kind: EventKind;
  done: boolean;
  link?: { type: LinkType; id: string; title: string };
};
export type NewEvent = Omit<PlannerEvent, "id" | "done">;

async function eventsRef() {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error("Not signed in to Firebase. Please log out and log back in.");
  return collection(db, "users", auth.currentUser.uid, "plannerEvents");
}

const byTime = (a: PlannerEvent, b: PlannerEvent) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title);

/** Events from `from` to `to` inclusive (both "YYYY-MM-DD"), in time order. */
export async function listEvents(from: string, to: string): Promise<PlannerEvent[]> {
  const snap = await getDocs(query(await eventsRef(), where("date", ">=", from), where("date", "<=", to)));
  return snap.docs
    .map((d) => {
      const x = d.data();
      return { id: d.id, title: x.title, date: x.date, start: x.start, end: x.end, kind: x.kind, done: Boolean(x.done), link: x.link } as PlannerEvent;
    })
    .sort(byTime);
}

export async function addEvent(e: NewEvent): Promise<PlannerEvent> {
  // Firestore rejects `undefined`, so only include the link when there is one.
  const data = { title: e.title, date: e.date, start: e.start, end: e.end, kind: e.kind, done: false, ...(e.link ? { link: e.link } : {}) };
  const ref = await addDoc(await eventsRef(), { ...data, createdAt: serverTimestamp() });
  return { id: ref.id, ...data };
}

export async function setEventDone(id: string, done: boolean) {
  await updateDoc(doc(await eventsRef(), id), { done });
}

export async function deleteEvent(id: string) {
  await deleteDoc(doc(await eventsRef(), id));
}

// ── Date helpers (local time) ──
export const toKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const fromKey = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (k: string, n: number) => {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return toKey(d);
};
/** Monday of the week containing `k`. */
export const weekStart = (k: string) => {
  const d = fromKey(k);
  return addDays(k, -((d.getDay() + 6) % 7));
};
export const fmtTime = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export const KIND_TONE: Record<EventKind, string> = { study: "bg-indigo", quiz: "bg-lemon", guide: "bg-mint", flashcards: "bg-sky", exam: "bg-coral" };
export const KIND_LABEL: Record<EventKind, string> = { study: "Study session", quiz: "Practice quiz", guide: "Study guide", flashcards: "Flashcards", exam: "Exam" };

const LINK_PATH: Record<LinkType, string> = { guide: "guides", quiz: "quizzes", flashcards: "flashcards" };
/** Where "Start" goes for an event: the linked guide/quiz/set opened directly, or the planner when nothing is linked. */
export const eventHref = (e: Pick<PlannerEvent, "link">) => (e.link ? `/dashboard/${LINK_PATH[e.link.type]}?open=${encodeURIComponent(e.link.id)}` : "/dashboard/planner");

export const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

/** "Today", "Tomorrow", a weekday within the next week, otherwise "Dec 3". */
export function dayLabel(date: string, today: string) {
  if (date === today) return "Today";
  if (date === addDays(today, 1)) return "Tomorrow";
  const d = fromKey(date);
  const ahead = (d.getTime() - fromKey(today).getTime()) / 86400000;
  return ahead > 0 && ahead < 7 ? d.toLocaleDateString(undefined, { weekday: "short" }) : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export type FocusState = "now" | "next" | "late" | "";
export type PlanSummary = { focus: PlannerEvent | null; focusState: FocusState; leftToday: number; doneToday: number; overdue: number; upcoming: PlannerEvent[]; nextUp: PlannerEvent | null };

/**
 * What the dashboard shows. `events` must be in time order and cover at least a few days either side of today.
 * - focus: the session happening now, else the next one today, else (everything today has ended) the earliest unfinished one.
 * - leftToday: unfinished sessions today that haven't ended yet. upcoming: those plus later days, focus excluded.
 * - overdue: unfinished sessions on earlier days, or earlier today and already over (the focus session is not counted).
 */
export function summarizePlan(events: PlannerEvent[], today: string, nowMin: number): PlanSummary {
  const open = events.filter((e) => !e.done);
  const todays = open.filter((e) => e.date === today);
  const active = todays.filter((e) => toMinutes(e.end) > nowMin);
  const running = (e: PlannerEvent) => toMinutes(e.start) <= nowMin;
  const focus = active.find(running) ?? active[0] ?? todays[0] ?? null;
  const focusState: FocusState = !focus ? "" : toMinutes(focus.end) <= nowMin ? "late" : running(focus) ? "now" : "next";
  const later = open.filter((e) => e.id !== focus?.id && (e.date > today || (e.date === today && toMinutes(e.end) > nowMin)));
  return {
    focus,
    focusState,
    leftToday: active.length,
    doneToday: events.filter((e) => e.date === today && e.done).length,
    overdue: open.filter((e) => e.id !== focus?.id && (e.date < today || (e.date === today && toMinutes(e.end) <= nowMin))).length,
    upcoming: later.slice(0, 3),
    nextUp: later.find((e) => e.date > today) ?? null,
  };
}
