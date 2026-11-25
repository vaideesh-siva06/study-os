"use client";

import Link from "next/link";
import { FaFire } from "react-icons/fa";
import { FiArrowRight, FiBookOpen, FiCheck, FiClock, FiZap } from "react-icons/fi";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { recordVisit } from "@/lib/streak";
import { listAttempts, type Attempt } from "@/lib/quizzes";
import { addDays, dayLabel, eventHref, fmtTime, KIND_LABEL, KIND_TONE, listEvents, setEventDone, summarizePlan, toKey, toMinutes, type PlannerEvent } from "@/lib/planner";
import { CountUp, Reveal, Stagger } from "../components/motion";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** Accuracy ring (SVG) */
function Ring({ pct }: { pct: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-36 shrink-0 place-items-center">
      <svg viewBox="0 0 128 128" className="size-full -rotate-90">
        <circle cx="64" cy="64" r={r} fill="none" stroke="var(--color-ink)" strokeOpacity=".1" strokeWidth="14" />
        <circle cx="64" cy="64" r={r} fill="none" stroke="var(--color-indigo)" strokeWidth="14" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
      </svg>
      <div className="absolute text-center">
        <p className="font-serif text-3xl font-black leading-none"><CountUp to={pct} suffix="%" /></p>
        <p className="mt-1 font-mono text-[10px] font-bold uppercase text-ink/55">Accuracy</p>
      </div>
    </div>
  );
}

type Day = { d: string; v: number | null };

const localKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Quiz accuracy per day for the last 7 days (null = no quiz taken that day). */
function lastWeek(attempts: Attempt[]): Day[] {
  return Array.from({ length: 7 }, (_, n) => {
    const day = new Date();
    day.setDate(day.getDate() - (6 - n));
    const todays = attempts.filter((a) => localKey(a.createdAt) === localKey(day));
    const total = todays.reduce((t, a) => t + a.total, 0);
    const correct = todays.reduce((t, a) => t + a.score, 0);
    return { d: day.toLocaleDateString(undefined, { weekday: "short" }), v: total ? Math.round((correct / total) * 100) : null };
  });
}

/** Weekly quiz-accuracy line chart (SVG). Days without a quiz leave a gap. */
function Trend({ days }: { days: Day[] }) {
  const W = 420, H = 150, pad = 18;
  const x = (i: number) => pad + (i * (W - pad * 2)) / (days.length - 1);
  const y = (v: number) => H - 24 - (v / 100) * (H - 44);
  // Connect only consecutive days that have data.
  const runs: string[] = [];
  let cur: string[] = [];
  days.forEach((p, i) => {
    if (p.v === null) {
      if (cur.length > 1) runs.push(cur.join(" "));
      cur = [];
    } else cur.push(`${x(i)},${y(p.v)}`);
  });
  if (cur.length > 1) runs.push(cur.join(" "));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Quiz accuracy over the past week">
      {[0, 1, 2].map((i) => <line key={i} x1={pad} x2={W - pad} y1={20 + i * 45} y2={20 + i * 45} stroke="var(--color-ink)" strokeOpacity=".08" />)}
      {runs.map((pts) => <polyline key={pts} points={pts} fill="none" stroke="var(--color-coral)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />)}
      {days.map((p, i) => (
        <g key={i}>
          {p.v !== null && <circle cx={x(i)} cy={y(p.v)} r="5" fill="white" stroke="var(--color-ink)" strokeWidth="2.5"><title>{`${p.d}: ${p.v}%`}</title></circle>}
          <text x={x(i)} y={H - 4} textAnchor="middle" fontSize="11" fill="var(--color-ink)" fillOpacity=".6" fontFamily="var(--font-geist-mono)">{p.d}</text>
        </g>
      ))}
    </svg>
  );
}

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const [streak, setStreak] = useState<number | null>(null);
  const [attempts, setAttempts] = useState<Attempt[] | null>(null); // null = loading

  // Quiz results (saved when a quiz is finished) drive "Your progress".
  useEffect(() => {
    if (!user) return;
    listAttempts()
      .then(setAttempts)
      .catch((e) => {
        console.error("Progress unavailable:", e.message);
        setAttempts([]);
      });
  }, [user]);

  const { accuracy, days, quizzesTaken } = useMemo(() => {
    // attempts is null during prerender; don't touch `new Date()` until real data has loaded on the client.
    if (attempts === null) return { accuracy: 0, days: [] as Day[], quizzesTaken: 0 };
    const list = attempts;
    const total = list.reduce((t, a) => t + a.total, 0);
    const correct = list.reduce((t, a) => t + a.score, 0);
    return { accuracy: total ? Math.round((correct / total) * 100) : 0, days: lastWeek(list), quizzesTaken: list.length };
  }, [attempts]);

  // The planner drives "Today's focus" and "Upcoming reviews". `today`/`nowMin` are read on the client only (never while prerendering).
  const [plan, setPlan] = useState<{ events: PlannerEvent[]; today: string; nowMin: number } | "error" | null>(null); // null = loading
  useEffect(() => {
    if (!user) return;
    const now = new Date();
    const today = toKey(now);
    listEvents(addDays(today, -7), addDays(today, 30))
      .then((events) => setPlan({ events, today, nowMin: now.getHours() * 60 + now.getMinutes() }))
      .catch((e) => {
        console.error("Planner unavailable:", e.message);
        setPlan("error");
      });
  }, [user]);

  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState("");

  const { focus, focusState, leftToday, doneToday, overdue, upcoming, nextUp } = useMemo(
    () => (plan && plan !== "error" ? summarizePlan(plan.events, plan.today, plan.nowMin) : summarizePlan([], "", 0)),
    [plan],
  );

  /** Marks the focus session done: saved to the planner, and the card moves on to the next session. */
  const completeFocus = async () => {
    if (!focus || completing) return;
    setCompleting(true);
    setCompleteError("");
    try {
      await setEventDone(focus.id, true);
      setPlan((p) => (p && p !== "error" ? { ...p, events: p.events.map((e) => (e.id === focus.id ? { ...e, done: true } : e)) } : p));
    } catch (e) {
      setCompleteError(`Couldn't mark it done: ${(e as Error).message}`);
    } finally {
      setCompleting(false);
    }
  };

  // Record today's visit in Firestore and read back the streak.
  useEffect(() => {
    if (!user) return;
    recordVisit()
      .then((r) => setStreak(r.streak))
      .catch((e) => console.error("Streak unavailable:", e.message));
  }, [user]);

  if (loading) {
    return (
      <main className="paper flex min-h-screen items-center justify-center text-ink">
        <div className="flex flex-col items-center gap-3">
          <span className="animate-spin-slow grid size-10 place-items-center rounded-xl bg-indigo text-lg text-white">✦</span>
          <p className="font-mono text-xs uppercase tracking-wider text-ink/70">Booting StudyOS Workspace…</p>
        </div>
      </main>
    );
  }

  const name = user?.displayName || user?.email?.split("@")[0] || "Scholar";

  return (
    <>
      <main className="min-w-0 flex-1 px-5 pb-28 pt-8 md:px-10 md:pb-12">
        <div className="mx-auto max-w-5xl space-y-6">
          {/* Greeting + streak */}
          <Reveal variant="down" className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-serif text-3xl font-black tracking-tight md:text-4xl">
                {greeting()}, {name}!
              </h1>
              <p className="mt-1 flex items-center gap-1.5 text-ink/70">
                {streak === null ? "Welcome back!" : streak === 1 ? "Day 1 — a great start! Come back tomorrow to build your streak." : `Keep going — you're on a ${streak} day streak!`} <FaFire className="text-coral" aria-hidden />
              </p>
            </div>
            <div className="rounded-2xl border-2 border-ink bg-white px-5 py-2.5 text-center shadow-[4px_4px_0_var(--color-ink)]">
              <p className="flex items-center justify-center gap-1.5 text-2xl font-black leading-tight"><FaFire className="text-coral" aria-hidden /> <CountUp key={streak ?? 0} to={streak ?? 0} /></p>
              <p className="font-mono text-[10px] font-bold uppercase text-ink/55">Day streak</p>
            </div>
          </Reveal>

          {/* Today's focus */}
          <Reveal variant="up" delay={100}>
            <section className="relative overflow-hidden rounded-3xl border-2 border-ink bg-lemon p-6 shadow-[8px_8px_0_var(--color-ink)] md:p-8">
              <FiBookOpen aria-hidden className="animate-floaty absolute -bottom-4 right-6 size-40 text-ink/10 md:size-56" />
              <p className="font-mono text-xs font-bold uppercase tracking-widest">Today&apos;s focus{focus ? ` · ${focusState === "now" ? "happening now" : focusState === "next" ? "up next" : "not done yet"}` : ""}</p>
              {plan === null ? (
                <p className="mt-3 font-mono text-sm text-ink/60" role="status">Loading your plan…</p>
              ) : plan === "error" ? (
                <>
                  <h2 className="mt-2 font-serif text-2xl font-black md:text-3xl">Couldn&apos;t load your plan</h2>
                  <p className="mt-2 text-sm font-medium text-ink/75">Check your connection and refresh. Your planner is still safe.</p>
                </>
              ) : focus ? (
                <>
                  <h2 className="mt-2 font-serif text-3xl font-black md:text-4xl">{focus.title}</h2>
                  <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium text-ink/75">
                    <span className="flex items-center gap-1.5"><FiClock aria-hidden /> {fmtTime(focus.start)} – {fmtTime(focus.end)} · {toMinutes(focus.end) - toMinutes(focus.start)} min</span>
                    <span className="flex items-center gap-1.5"><FiZap aria-hidden /> {focus.link ? `${KIND_LABEL[focus.link.type]}: ${focus.link.title}` : KIND_LABEL[focus.kind]}</span>
                  </p>
                  <p className="mt-1 text-xs font-medium text-ink/60">
                    {focusState === "late" ? "This session's time has passed and it isn't marked done" : leftToday === 1 ? "Your only session left today" : `${leftToday} sessions left today`}{doneToday ? ` · ${doneToday} done` : ""}
                    {overdue > 0 && <> · <Link href="/dashboard/planner" className="font-bold text-indigo underline">{overdue} overdue</Link></>}
                  </p>
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Link href={eventHref(focus)} className="inline-flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-indigo px-5 py-3 font-bold text-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[4px_7px_0_var(--color-ink)]">
                      {focus.link ? "Start studying" : "Open planner"} <FiArrowRight />
                    </Link>
                    <button type="button" onClick={completeFocus} disabled={completing} className="inline-flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-white px-5 py-3 font-bold shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:bg-mint disabled:cursor-wait disabled:opacity-60">
                      <FiCheck aria-hidden /> {completing ? "Saving…" : "Mark done"}
                    </button>
                  </div>
                  {completeError && <p role="alert" className="mt-3 rounded-lg border-2 border-ink bg-coral/30 px-3 py-2 text-sm font-bold">{completeError}</p>}
                </>
              ) : (
                <>
                  <h2 className="mt-2 font-serif text-3xl font-black md:text-4xl">{doneToday ? "All done for today ✓" : "Nothing planned today"}</h2>
                  <p className="mt-2 text-sm font-medium text-ink/75">
                    {doneToday ? `You finished ${doneToday} session${doneToday === 1 ? "" : "s"}. ` : ""}
                    {nextUp ? `Next up: ${nextUp.title} · ${dayLabel(nextUp.date, plan.today)} ${fmtTime(nextUp.start)}.` : "Nothing else is scheduled yet."}
                    {overdue > 0 && <> <Link href="/dashboard/planner" className="font-bold text-indigo underline">{overdue} overdue</Link>.</>}
                  </p>
                  <Link href="/dashboard/planner" className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-indigo px-5 py-3 font-bold text-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[4px_7px_0_var(--color-ink)]">
                    {doneToday ? "Open planner" : "Plan your day"} <FiArrowRight />
                  </Link>
                </>
              )}
            </section>
          </Reveal>

          <div className="grid gap-6 lg:grid-cols-5">
            {/* Progress */}
            <Reveal variant="up" delay={150} className="lg:col-span-3">
              <section className="h-full rounded-3xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]">
                <div className="flex items-center justify-between">
                  <h2 className="font-serif text-xl font-black">Your progress</h2>
                  <Link href="/dashboard/analytics" className="flex items-center gap-1 font-mono text-xs font-bold uppercase text-indigo hover:underline">View analytics <FiArrowRight /></Link>
                </div>
                {attempts === null ? (
                  <p className="mt-5 font-mono text-xs text-ink/55">Loading…</p>
                ) : quizzesTaken === 0 ? (
                  <p className="mt-5 rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-ink/60">
                    No quiz results yet. <Link href="/dashboard/quizzes" className="font-bold text-indigo hover:underline">Take a practice quiz</Link> to see your accuracy here.
                  </p>
                ) : (
                  <>
                    <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
                      <Ring key={accuracy} pct={accuracy} />
                      <div className="w-full min-w-0 flex-1"><Trend days={days} /></div>
                    </div>
                    <p className="mt-3 font-mono text-[11px] text-ink/55">Based on {quizzesTaken} quiz attempt{quizzesTaken === 1 ? "" : "s"} · weekly chart shows daily quiz accuracy</p>
                  </>
                )}
              </section>
            </Reveal>

            {/* Upcoming reviews */}
            <Reveal variant="up" delay={250} className="lg:col-span-2">
              <section className="h-full rounded-3xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]">
                <div className="flex items-center justify-between">
                  <h2 className="font-serif text-xl font-black">Upcoming reviews</h2>
                  <Link href="/dashboard/planner" className="flex items-center gap-1 font-mono text-xs font-bold uppercase text-indigo hover:underline">View all <FiArrowRight /></Link>
                </div>
                {plan === null ? (
                  <p className="mt-5 font-mono text-xs text-ink/55">Loading…</p>
                ) : plan === "error" ? (
                  <p className="mt-5 rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-sm text-ink/60">Couldn&apos;t load your planner.</p>
                ) : upcoming.length === 0 ? (
                  <p className="mt-5 rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-sm text-ink/60">
                    Nothing scheduled. <Link href="/dashboard/planner" className="font-bold text-indigo hover:underline">Add a review in the planner</Link>.
                  </p>
                ) : (
                  <Stagger step={100} start={300} variant="right" className="mt-4 space-y-3">
                    {upcoming.map((r) => (
                      <div key={r.id} className="flex items-center gap-3 rounded-2xl border-2 border-ink p-3">
                        <span className={`grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink ${KIND_TONE[r.kind]}`}><FiBookOpen /></span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold">{r.title}</p>
                          <p className="font-mono text-[11px] text-ink/55">{dayLabel(r.date, plan.today)} · {fmtTime(r.start)}</p>
                        </div>
                        <Link href={eventHref(r)} className="cursor-pointer rounded-lg border-2 border-ink bg-indigo px-3 py-1.5 text-xs font-bold text-white transition hover:-translate-y-0.5">{r.link ? "Review" : "Open"}</Link>
                      </div>
                    ))}
                  </Stagger>
                )}
              </section>
            </Reveal>
          </div>
        </div>
      </main>
    </>
  );
}
