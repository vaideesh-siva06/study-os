"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FiTrendingDown, FiTrendingUp, FiZap } from "react-icons/fi";
import PageHeader from "@/components/PageHeader";
import { useAuth } from "@/context/AuthContext";
import { listAttempts, type Attempt } from "@/lib/quizzes";
import { readStreak } from "@/lib/streak";
import { CountUp, Reveal, Stagger } from "../../components/motion";

const DAY = 86_400_000;
const pct = (correct: number, total: number) => (total ? Math.round((correct / total) * 100) : 0);
const sum = (a: Attempt[], f: "score" | "total") => a.reduce((t, x) => t + x[f], 0);

type Slice = { label: string; pct: number; count: number; color: string };

function Donut({ slices }: { slices: Slice[] }) {
  const r = 48, c = 2 * Math.PI * r;
  const total = slices.reduce((t, s) => t + s.count, 0) || 1;
  // Precompute each slice's start offset instead of mutating a variable during render.
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((t, s) => t + (s.count / total) * c, 0));
  return (
    <svg viewBox="0 0 128 128" className="size-40 -rotate-90 shrink-0" role="img" aria-label="Knowledge breakdown">
      {slices.map((s, i) => {
        const len = (s.count / total) * c;
        return len > 0 ? <circle key={s.label} cx="64" cy="64" r={r} fill="none" stroke={s.color} strokeWidth="18" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-starts[i]} /> : null;
      })}
      <circle cx="64" cy="64" r={r + 9} fill="none" stroke="var(--color-ink)" strokeWidth="2" />
      <circle cx="64" cy="64" r={r - 9} fill="none" stroke="var(--color-ink)" strokeWidth="2" />
    </svg>
  );
}

type TrendPoint = { v: number; date: string; title: string; score: number; total: number };

/** Accuracy of each recent quiz attempt, oldest to newest. Hover a point to see which quiz it was. */
function Trend({ points }: { points: TrendPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 460, H = 170, p = 20;
  const x = (i: number) => (points.length === 1 ? W / 2 : p + (i * (W - 2 * p)) / (points.length - 1));
  const y = (v: number) => H - 22 - (v / 100) * (H - 44);
  const hp = hover === null ? null : points[hover];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Quiz accuracy trend">
        {[0, 50, 100].map((t) => (
          <g key={t}>
            <line x1={p} x2={W - p} y1={y(t)} y2={y(t)} stroke="var(--color-ink)" strokeOpacity=".1" />
            <text x="0" y={y(t) + 4} fontSize="10" fill="var(--color-ink)" fillOpacity=".5">{t}%</text>
          </g>
        ))}
        {points.length > 1 && <polyline points={points.map((q, i) => `${x(i)},${y(q.v)}`).join(" ")} fill="none" stroke="var(--color-indigo)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />}
        {points.map((q, i) => (
          <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${q.title}: ${q.v}%`} className="cursor-pointer outline-none">
            <circle cx={x(i)} cy={y(q.v)} r="14" fill="transparent" />
            <circle cx={x(i)} cy={y(q.v)} r={hover === i ? 7 : 4.5} fill={hover === i ? "var(--color-lemon)" : "white"} stroke="var(--color-ink)" strokeWidth="2.5" />
          </g>
        ))}
      </svg>
      {hp && hover !== null && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 w-48 -translate-x-1/2 -translate-y-full rounded-xl border-2 border-ink bg-ink px-3 py-2 text-paper shadow-[3px_3px_0_var(--color-indigo)]"
          style={{ left: `${Math.min(Math.max((x(hover) / W) * 100, 22), 78)}%`, top: `calc(${(y(hp.v) / H) * 100}% - 12px)` }}
        >
          <p className="text-sm font-bold leading-snug">{hp.title}</p>
          <p className="mt-0.5 font-mono text-xs">{hp.v}% <span className="text-paper/60">({hp.score}/{hp.total} correct)</span></p>
          <p className="font-mono text-[10px] text-paper/60">{hp.date}</p>
        </div>
      )}
    </div>
  );
}

export default function AnalyticsPage() {
  const { user } = useAuth();
  const [attempts, setAttempts] = useState<Attempt[] | null>(null); // null = loading
  const [streak, setStreak] = useState({ streak: 0, longest: 0 });
  const [error, setError] = useState("");
  const [loadedAt, setLoadedAt] = useState(0); // time the data was loaded (kept in state so render stays pure)

  useEffect(() => {
    if (!user) return;
    Promise.all([listAttempts(), readStreak()])
      .then(([a, s]) => {
        setLoadedAt(Date.now());
        setAttempts(a);
        setStreak(s);
      })
      .catch((e) => {
        setError(`Couldn't load your analytics: ${e.message}`);
        setAttempts([]);
      });
  }, [user]);

  const data = useMemo(() => {
    if (attempts === null) return null; // don't read the clock until real data has loaded on the client
    const now = loadedAt;
    const recent = attempts.filter((a) => now - a.createdAt.getTime() <= 30 * DAY);
    const prior = attempts.filter((a) => {
      const age = now - a.createdAt.getTime();
      return age > 30 * DAY && age <= 60 * DAY;
    });
    const accuracy = pct(sum(recent, "score"), sum(recent, "total"));
    const delta = prior.length ? accuracy - pct(sum(prior, "score"), sum(prior, "total")) : null;

    // Topic = quiz. Its level comes from your most recent attempt at it (attempts are newest-first).
    const latest = new Map<string, Attempt>();
    attempts.forEach((a) => !latest.has(a.quizId) && latest.set(a.quizId, a));
    const topics = [...latest.values()].map((a) => ({ title: a.quizTitle, pct: pct(a.score, a.total) }));
    const strong = topics.filter((t) => t.pct >= 80);
    const practice = topics.filter((t) => t.pct >= 50 && t.pct < 80);
    const review = topics.filter((t) => t.pct < 50);
    const weakest = [...topics].filter((t) => t.pct < 80).sort((a, b) => a.pct - b.pct)[0] ?? null;

    const points = [...recent].reverse().slice(-12).map((a): TrendPoint => ({ v: pct(a.score, a.total), date: a.createdAt.toLocaleDateString(undefined, { month: "short", day: "numeric" }), title: a.quizTitle, score: a.score, total: a.total }));
    return { accuracy, delta, quizzes: recent.length, strong, practice, review, weakest, points, topics: topics.length };
  }, [attempts, loadedAt]);

  const slices: Slice[] = data
    ? [
        { label: "Strong (80%+)", count: data.strong.length, pct: pct(data.strong.length, data.topics), color: "var(--color-mint)" },
        { label: "Needs practice", count: data.practice.length, pct: pct(data.practice.length, data.topics), color: "var(--color-lemon)" },
        { label: "Needs review (<50%)", count: data.review.length, pct: pct(data.review.length, data.topics), color: "var(--color-coral)" },
      ]
    : [];

  const stats = [
    { label: "Quiz accuracy", to: data?.accuracy ?? 0, suffix: "%", tone: "bg-mint", delta: data?.delta ?? null },
    { label: "Quizzes taken", to: data?.quizzes ?? 0, tone: "bg-sky", delta: null },
    { label: "Topics mastered", to: data?.strong.length ?? 0, tone: "bg-lemon", delta: null },
    { label: "Day streak", to: streak.streak, tone: "bg-coral/60", note: `Best: ${streak.longest}` },
  ];

  const empty = data !== null && data.topics === 0;

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      <div className="mx-auto max-w-5xl space-y-6">
        <PageHeader
          title="Your Learning Analytics"
          subtitle="Based on your practice quiz results."
          action={<span className="rounded-xl border-2 border-ink bg-white px-4 py-2 font-mono text-xs font-bold shadow-[3px_3px_0_var(--color-ink)]">Last 30 days</span>}
        />

        {error && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{error}</p>}
        {empty && !error && (
          <p className="rounded-2xl border-2 border-dashed border-ink/40 p-5 text-center text-ink/60">
            No quiz results yet. <Link href="/dashboard/quizzes" className="font-bold text-indigo hover:underline">Take a practice quiz</Link> and your analytics will show up here.
          </p>
        )}

        <Stagger step={110} variant="up" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-3xl border-2 border-ink bg-white p-5 shadow-[6px_6px_0_var(--color-ink)]">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink/60">{s.label}</p>
              <p className="mt-2 font-serif text-5xl font-black"><CountUp key={s.to} to={s.to} suffix={s.suffix} /></p>
              {s.delta !== null && s.delta !== undefined ? (
                <span className={`mt-3 inline-flex items-center gap-1 rounded-full border-2 border-ink px-2.5 py-0.5 font-mono text-xs font-bold ${s.tone}`}>
                  {s.delta >= 0 ? <FiTrendingUp /> : <FiTrendingDown />} {s.delta >= 0 ? "+" : ""}{s.delta}% vs prior 30 days
                </span>
              ) : (
                "note" in s && <span className={`mt-3 inline-flex rounded-full border-2 border-ink px-2.5 py-0.5 font-mono text-xs font-bold ${s.tone}`}>{s.note}</span>
              )}
            </div>
          ))}
        </Stagger>

        <div className="grid gap-6 lg:grid-cols-2">
          <Reveal variant="left">
            <section className="h-full rounded-3xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]">
              <h2 className="font-serif text-xl font-black">Knowledge breakdown</h2>
              <p className="font-mono text-[11px] text-ink/55">Each quiz topic, by your latest score on it</p>
              {data === null ? (
                <p className="mt-5 font-mono text-xs text-ink/55">Loading…</p>
              ) : empty ? (
                <p className="mt-5 text-ink/60">Nothing to show yet.</p>
              ) : (
                <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
                  <Donut slices={slices} />
                  <ul className="space-y-3 text-sm font-bold">
                    {slices.map((s) => (
                      <li key={s.label} className="flex items-center gap-2.5"><span className="size-3.5 rounded-full border-2 border-ink" style={{ background: s.color }} />{s.label} <span className="font-mono text-ink/50">{s.count} · {s.pct}%</span></li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </Reveal>
          <Reveal variant="right">
            <section className="h-full rounded-3xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]">
              <h2 className="font-serif text-xl font-black">Quiz accuracy trend</h2>
              <p className="font-mono text-[11px] text-ink/55">Your last {data?.points.length || 0} quiz attempts</p>
              <div className="mt-5">
                {data === null ? <p className="font-mono text-xs text-ink/55">Loading…</p> : data.points.length === 0 ? <p className="text-ink/60">No attempts in the last 30 days.</p> : <Trend points={data.points} />}
              </div>
            </section>
          </Reveal>
        </div>

        <Reveal variant="up">
          <section className="flex flex-wrap items-center gap-4 rounded-3xl border-2 border-ink bg-lemon p-5 shadow-[6px_6px_0_var(--color-ink)]">
            <span className="grid size-11 place-items-center rounded-xl border-2 border-ink bg-white"><FiZap /></span>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider">Recommended for you</p>
              <p className="font-bold">
                {data === null ? "…" : data.weakest ? `Focus more on ${data.weakest.title} (${data.weakest.pct}%)` : empty ? "Take your first practice quiz to get recommendations" : "Great work — every topic is in the strong zone!"}
              </p>
            </div>
            <Link href="/dashboard/quizzes" className="rounded-xl border-2 border-ink bg-ink px-5 py-2 font-bold text-paper transition hover:-translate-y-0.5">{data?.weakest ? "Review" : "Go to quizzes"}</Link>
          </section>
        </Reveal>
      </div>
    </main>
  );
}
