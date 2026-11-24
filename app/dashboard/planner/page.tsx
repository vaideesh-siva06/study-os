"use client";

import { useState } from "react";
import { FiChevronLeft, FiChevronRight, FiPlus, FiStar } from "react-icons/fi";
import PageHeader from "@/components/PageHeader";
import { Reveal, Stagger } from "../../components/motion";

const days = [
  { d: "Mon", n: 23 }, { d: "Tue", n: 24 }, { d: "Wed", n: 25 }, { d: "Thu", n: 26 },
  { d: "Fri", n: 27 }, { d: "Sat", n: 28 }, { d: "Sun", n: 29 },
];

const events: Record<number, { title: string; time: string; tone: string }[]> = {
  23: [{ title: "Calculus – Integrals", time: "9:00 AM – 9:30 AM", tone: "bg-coral" }],
  24: [{ title: "Stereochemistry review", time: "4:00 PM – 4:45 PM", tone: "bg-mint" }],
  25: [
    { title: "Calculus – Integrals", time: "9:00 AM – 9:30 AM", tone: "bg-coral" },
    { title: "Linear Algebra Review", time: "2:00 PM – 2:30 PM", tone: "bg-indigo" },
    { title: "Practice Quiz: ML Basics", time: "5:00 PM – 5:30 PM", tone: "bg-lemon" },
  ],
  26: [{ title: "Mock exam #1", time: "10:00 AM – 11:30 AM", tone: "bg-coral" }],
  27: [],
  28: [{ title: "Statistics – Hypothesis tests", time: "11:00 AM – 12:00 PM", tone: "bg-sky" }],
  29: [],
};

export default function PlannerPage() {
  const [sel, setSel] = useState(25);
  const list = events[sel] ?? [];

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader
          title="Study Planner"
          subtitle="Plan your study schedule and stay on track."
          action={<button type="button" className="flex cursor-pointer items-center gap-1.5 rounded-xl border-2 border-ink bg-indigo px-4 py-2 text-sm font-bold text-white shadow-[3px_3px_0_var(--color-ink)] transition hover:-translate-y-0.5"><FiPlus /> Add event</button>}
        />

        <Reveal variant="up" delay={100}>
          <div className="flex items-center gap-2 rounded-3xl border-2 border-ink bg-white p-3 shadow-[6px_6px_0_var(--color-ink)]">
            <button type="button" aria-label="Previous week" className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-paper"><FiChevronLeft /></button>
            <div className="grid flex-1 grid-cols-7 gap-1.5">
              {days.map((x) => (
                <button key={x.n} type="button" onClick={() => setSel(x.n)} aria-pressed={sel === x.n} className={`cursor-pointer rounded-2xl border-2 py-2 text-center transition ${sel === x.n ? "border-ink bg-lemon shadow-[3px_3px_0_var(--color-ink)]" : "border-transparent hover:border-ink"}`}>
                  <span className="block font-mono text-[10px] font-bold uppercase text-ink/60">{x.d}</span>
                  <span className="block font-serif text-xl font-black">{x.n}</span>
                  {(events[x.n]?.length ?? 0) > 0 && <span className="mx-auto mt-0.5 block size-1.5 rounded-full bg-indigo" />}
                </button>
              ))}
            </div>
            <button type="button" aria-label="Next week" className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-paper"><FiChevronRight /></button>
          </div>
        </Reveal>

        <div key={sel}>
          {list.length === 0 ? (
            <Reveal variant="scale"><p className="rounded-3xl border-2 border-dashed border-ink bg-white p-10 text-center font-bold text-ink/60">Nothing planned — enjoy the break ✦</p></Reveal>
          ) : (
            <Stagger step={90} variant="up" className="space-y-3">
              {list.map((e) => (
                <div key={e.title} className="flex items-center gap-4 rounded-2xl border-2 border-ink bg-white p-4 shadow-[4px_4px_0_var(--color-ink)]">
                  <span className={`size-3.5 shrink-0 rounded-full border-2 border-ink ${e.tone}`} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{e.title}</p>
                    <p className="font-mono text-[11px] text-ink/55">{e.time}</p>
                  </div>
                  <button type="button" className="cursor-pointer rounded-lg border-2 border-ink bg-coral/80 px-4 py-1.5 text-sm font-bold transition hover:-translate-y-0.5">Start</button>
                </div>
              ))}
            </Stagger>
          )}
        </div>

        <Reveal variant="up" delay={150}>
          <p className="flex items-center gap-3 rounded-2xl border-2 border-ink bg-mint p-4 text-sm font-medium">
            <FiStar className="shrink-0" /> <span><b>Pro tip:</b> Review your weak topics 1 day after studying for better retention!</span>
          </p>
        </Reveal>
      </div>
    </main>
  );
}
