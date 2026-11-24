"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import {
  FcCalendar,
  FcAnswers,
  FcAssistant,
  FcSurvey,
  FcAlarmClock,
  FcDocument,
} from "react-icons/fc";
import type { IconType } from "react-icons";
import { FaFire } from "react-icons/fa";
import { Float, Marker, Reveal, ScrollFill, ScrollProgress, Stagger, Typewriter } from "./components/motion";

/* ----------------------------- content ----------------------------- */

interface AppItem {
  name: string;
  icon: IconType;
  bg: string;
  d: string;
}

const apps: AppItem[] = [
  { name: "Planner", icon: FcCalendar, bg: "bg-lemon", d: "Exam date in, day-by-day schedule out. Re-plans itself when you fall behind." },
  { name: "Cards", icon: FcAnswers, bg: "bg-mint", d: "Flashcards auto-built from your material, scheduled with spaced repetition." },
  { name: "Tutor", icon: FcAssistant, bg: "bg-lilac", d: "Ask anything about your notes. Answers cite the exact slide or page." },
  { name: "Exams", icon: FcSurvey, bg: "bg-coral/80", d: "Timed mock tests from your syllabus, graded the second you finish." },
  { name: "Focus", icon: FcAlarmClock, bg: "bg-sky", d: "Deep-work sessions, soft nudges and streaks that keep you showing up." },
  { name: "Notes", icon: FcDocument, bg: "bg-white", d: "Messy lecture audio and photos become clean, searchable notes." },
];

const boot = [
  ["Mounting syllabus in cloud", "0.2s"],
  ["Indexed 412 slides · 38 PDFs · 14 lectures", "4.1s"],
  ["Extracted 126 key concepts", "2.7s"],
  ["Weak spots found: Stereochemistry, SN1 / SN2", "0.9s"],
  ["Built 6-day plan → Final in 6 days", "1.3s"],
];

const steps = [
  { n: "01", t: "Drop in your material", d: "Slides, PDFs, recordings, Canvas pages, a photo of the whiteboard. StudyOS reads all of it right in your browser.", c: "bg-lemon" },
  { n: "02", t: "Get a plan that fits you", d: "Tell it your exam date and free hours. It schedules every session and adapts as you go.", c: "bg-mint" },
  { n: "03", t: "Study. Get tested. Repeat.", d: "Short sessions and adaptive quizzes focus on exactly what you're about to forget.", c: "bg-lilac" },
];

const notes = [
  { q: "From 'where do I even start' to a 3.9 in Orgo. The quizzes were basically my TA.", n: "Maya R.", r: "Pre-med, UT Austin", c: "bg-lemon", rot: "-3deg" },
  { q: "It turned 400 slides into a 6-day plan. I finally knew what to review.", n: "Daniel K.", r: "Engineering, Georgia Tech", c: "bg-mint", rot: "2deg" },
  { q: "The 'explain it like I'm five' button saved my stats grade. Twice.", n: "Priya S.", r: "Econ, NYU", c: "bg-coral/80", rot: "-1.5deg" },
];

const faqs = [
  { q: "What is StudyOS?", a: "An AI-powered study operating system. It turns your course material into notes, flashcards, practice exams and a personalized schedule, then keeps you on track until test day." },
  { q: "Do I need to download or install an app?", a: "No! StudyOS is 100% web-based. You can open it in any browser (Chrome, Safari, Firefox, Edge, Arc) on your Mac, Windows PC, iPad, or phone. All your work saves in the cloud automatically." },
  { q: "Is it free?", a: "Yes. The free plan includes unlimited notes and a daily allowance of AI quizzes. Pro unlocks unlimited generation, exam simulations and priority AI processing." },
  { q: "Does it do my assignments for me?", a: "No. StudyOS is built to help you understand. It explains, quizzes and coaches, and always shows its sources." },
  { q: "What can I upload?", a: "PDFs, slides, Word and Google Docs, lecture audio, YouTube links, photos of handwritten notes, and Canvas / Notion imports." },
  { q: "Is my data private?", a: "Your material stays yours. We never train models on your uploads, and you can delete everything in one click." },
];

/* ----------------------------- pieces ----------------------------- */

function Win({ title, tone = "bg-white", className = "", children }: { title: string; tone?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`overflow-hidden rounded-2xl border-2 border-ink bg-white text-ink shadow-[6px_6px_0_var(--color-ink)] ${className}`}>
      <div className={`flex items-center gap-1.5 border-b-2 border-ink px-3 py-2 text-ink ${tone}`}>
        <i className="size-2.5 rounded-full border border-ink bg-coral" />
        <i className="size-2.5 rounded-full border border-ink bg-lemon" />
        <i className="size-2.5 rounded-full border border-ink bg-mint" />
        <span className="ml-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink">{title}</span>
      </div>
      <div className="p-4 text-ink">{children}</div>
    </div>
  );
}

function Check({ done = false }: { done?: boolean }) {
  return (
    <span className={`grid size-4 shrink-0 place-items-center rounded border-2 border-ink text-[10px] font-bold ${done ? "bg-mint text-ink" : "bg-white text-ink"}`}>
      {done ? "✓" : ""}
    </span>
  );
}

function Desktop() {
  return (
    <div className="relative mx-auto mt-16 grid max-w-6xl gap-6 px-5 md:mt-20 md:block md:h-[600px]">
      {/* tutor — center */}
      <div className="md:absolute md:left-1/2 md:top-10 md:-ml-[210px] md:w-[420px]">
        <Reveal variant="scale" delay={500}>
          <Float speed={0.05}>
            <Win title="tutor.app · web" tone="bg-lilac">
              <div className="space-y-2.5 text-sm">
                <p className="ml-auto w-fit rounded-2xl rounded-br-sm bg-ink px-3.5 py-2 text-paper">Why is SN2 faster on primary carbons?</p>
                <p className="w-fit max-w-[92%] rounded-2xl rounded-bl-sm bg-paper px-3.5 py-2 leading-relaxed text-ink">
                  <Typewriter text="Less crowding. The nucleophile can attack from the back without bumping into bulky groups. See slide 42." delay={1400} />
                </p>
                <div className="flex items-center justify-between rounded-xl border-2 border-ink bg-white px-3 py-2 text-ink/60">
                  Ask about your notes…
                  <span className="animate-ping-soft grid size-6 place-items-center rounded-full bg-indigo text-[10px] text-white">▶</span>
                </div>
              </div>
            </Win>
          </Float>
        </Reveal>
      </div>

      {/* planner — left */}
      <div className="md:absolute md:left-0 md:top-0 md:w-[270px]">
        <Reveal variant="left" delay={700}>
          <Float speed={0.12}>
            <Win title="planner" tone="bg-lemon">
              <p className="font-serif text-lg font-bold text-ink">This week</p>
              <ul className="mt-3 space-y-2.5 text-sm text-ink">
                {[["Reaction mechanisms", true], ["Stereochemistry", false], ["Mock exam #1", false]].map(([t, d]) => (
                  <li key={String(t)} className="flex items-center gap-2.5 text-ink"><Check done={Boolean(d)} />{t}</li>
                ))}
              </ul>
            </Win>
          </Float>
        </Reveal>
      </div>

      {/* flashcard — right */}
      <div className="md:absolute md:right-0 md:top-2 md:w-[250px]">
        <Reveal variant="right" delay={800}>
          <Float speed={0.16}>
            <Win title="cards · 14/40" tone="bg-mint">
              <p className="font-serif text-lg font-bold leading-snug text-ink">Why does SN1 give a racemic mixture?</p>
              <div className="mt-4 flex gap-2 font-mono text-[11px] font-semibold text-ink">
                <span className="rounded-full border-2 border-ink bg-coral/70 px-2.5 py-0.5 text-ink">again</span>
                <span className="rounded-full border-2 border-ink bg-lemon px-2.5 py-0.5 text-ink">good</span>
                <span className="rounded-full border-2 border-ink bg-mint px-2.5 py-0.5 text-ink">easy</span>
              </div>
            </Win>
          </Float>
        </Reveal>
      </div>

      {/* focus timer — bottom left */}
      <div className="md:absolute md:bottom-4 md:left-[6%] md:w-[220px]">
        <Reveal variant="up" delay={1000}>
          <Float speed={0.22}>
            <Win title="focus" tone="bg-sky">
              <div className="flex items-center gap-4 text-ink">
                <div className="grid size-20 shrink-0 place-items-center rounded-full" style={{ background: "conic-gradient(var(--color-indigo) 0 62%, #e6dfcf 0)" }}>
                  <div className="grid size-14 place-items-center rounded-full bg-white font-mono text-sm font-bold text-ink">24:10</div>
                </div>
                <div><p className="flex items-center gap-1.5 text-3xl font-bold text-ink"><FaFire className="text-coral" aria-hidden /> 12</p><p className="text-xs text-ink/75">day streak</p></div>
              </div>
            </Win>
          </Float>
        </Reveal>
      </div>

      {/* mastery — bottom right */}
      <div className="md:absolute md:bottom-0 md:right-[7%] md:w-[250px]">
        <Reveal variant="up" delay={1100}>
          <Float speed={0.2}>
            <Win title="mastery" tone="bg-coral/70">
              <div className="flex h-16 items-end gap-1.5">
                {[30, 42, 38, 58, 66, 80].map((h, i) => (
                  <div key={i} className="flex-1 rounded-t border-2 border-b-0 border-ink bg-indigo" style={{ height: `${h}%` }} />
                ))}
              </div>
              <p className="mt-2 font-mono text-[11px] font-semibold text-ink">72% ready · exam in 6d</p>
            </Win>
          </Float>
        </Reveal>
      </div>

      {/* sticky note */}
      <div className="hidden md:absolute md:left-[26%] md:top-[400px] md:block">
        <Reveal variant="pop" delay={1300} style={{ ["--r" as string]: "-6deg" }}>
          <div className="animate-floaty -rotate-6 rounded-md bg-lemon px-5 py-3 font-serif text-lg font-bold text-ink shadow-[4px_4px_0_var(--color-ink)] ring-2 ring-ink">
            You&apos;ve got this ✦
          </div>
        </Reveal>
      </div>
    </div>
  );
}

/* ------------------------------ page ------------------------------ */

export default function Home() {
  return (
    <main id="top" className="overflow-x-clip text-ink">
      <ScrollProgress />

      {/* MENU BAR */}
      <Navbar />

      {/* HERO */}
      <section className="paper relative pb-24 pt-16 md:pt-24 text-ink">
        <div className="mx-auto max-w-4xl px-5 text-center">
          <Reveal variant="down">
            <span className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-white px-4 py-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-ink">
              <span className="size-2 rounded-full bg-mint ring-2 ring-ink" /> 100% Web Based · Instant Browser Access
            </span>
          </Reveal>
          <Reveal variant="blur" delay={150}>
            <h1 className="mt-7 font-serif text-5xl font-black leading-[1.02] tracking-tight text-ink sm:text-7xl md:text-8xl">
              The operating system for your <Marker>semester.</Marker>
            </h1>
          </Reveal>
          <Reveal variant="up" delay={350}>
            <p className="mx-auto mt-6 max-w-xl text-lg text-ink/80 md:text-xl">
              Drop in your slides and lectures directly in your browser. StudyOS builds the plan, the flashcards, the practice exams, and a tutor that actually read your notes.
            </p>
          </Reveal>
          <Reveal variant="up" delay={500}>
            <div id="get" className="mt-9 flex flex-wrap justify-center gap-3">
              <Link
                href="/signup"
                className="rounded-xl border-2 border-ink bg-indigo px-7 py-3.5 font-bold text-white shadow-[5px_5px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[5px_8px_0_var(--color-ink)] cursor-pointer"
              >
                Start in Browser — It&apos;s Free ✦
              </Link>
              <Link
                href="/login"
                className="rounded-xl border-2 border-ink bg-white px-7 py-3.5 font-bold text-ink shadow-[5px_5px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[5px_8px_0_var(--color-ink)] cursor-pointer"
              >
                Log In →
              </Link>
            </div>
            <p className="mt-4 text-sm text-ink/65">Purely web-based · Zero downloads · Free forever plan</p>
          </Reveal>
        </div>
        <Desktop />
      </section>

      {/* MARQUEE */}
      <div className="overflow-hidden border-y-2 border-ink bg-ink py-4 text-paper">
        <div className="animate-marquee flex w-max gap-10 font-serif text-2xl font-bold">
          {[0, 1].map((k) => (
            <div key={k} className="flex gap-10" aria-hidden={k === 1}>
              {["Calculus", "Organic Chem", "Biology", "Physics", "Economics", "History", "Computer Science", "Statistics", "Psychology", "Law"].map((s) => (
                <span key={s} className="flex items-center gap-10 text-paper">{s}<span className="text-lemon">✦</span></span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* APPS */}
      <section id="apps" className="mx-auto max-w-6xl px-5 py-28 text-ink">
        <Reveal variant="up">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-indigo">/ apps</p>
          <h2 className="mt-3 max-w-3xl font-serif text-4xl font-black leading-tight tracking-tight text-ink md:text-6xl">
            Six apps. One OS. <Marker color="#7ee0b5">Zero tab-juggling.</Marker>
          </h2>
        </Reveal>
        <Stagger step={110} variant="pop" className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {apps.map((a) => {
            const Icon = a.icon;
            return (
              <article key={a.name} className="group h-full rounded-3xl border-2 border-ink bg-white p-6 text-ink shadow-[6px_6px_0_var(--color-ink)] transition duration-300 hover:-translate-y-1.5 hover:rotate-[-1deg] hover:shadow-[6px_12px_0_var(--color-ink)]">
                <span className={`grid size-16 place-items-center rounded-2xl border-2 border-ink transition duration-300 group-hover:rotate-12 group-hover:scale-110 ${a.bg}`}>
                  <Icon className="size-8" />
                </span>
                <h3 className="mt-5 font-serif text-2xl font-bold text-ink">{a.name}</h3>
                <p className="mt-2 text-ink/80">{a.d}</p>
              </article>
            );
          })}
        </Stagger>
      </section>

      {/* BOOT */}
      <section id="boot" className="border-y-2 border-ink bg-ink py-28 text-paper">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 lg:grid-cols-2">
          <div>
            <Reveal variant="left">
              <p className="font-mono text-xs font-semibold uppercase tracking-widest text-lemon">/ boot sequence</p>
              <h2 className="mt-3 font-serif text-4xl font-black leading-tight tracking-tight text-paper md:text-6xl">
                From a pile of PDFs to a plan in <span className="text-lemon">60 seconds.</span>
              </h2>
              <p className="mt-5 max-w-md text-lg text-paper/85">
                No downloads, no installations, no folders. StudyOS runs in your browser, processes everything in the cloud, and boots a plan that&apos;s ready before your coffee is.
              </p>
            </Reveal>
          </div>
          <Reveal variant="right" delay={150}>
            <div className="rounded-2xl border-2 border-paper/30 bg-[#0b0b13] p-5 font-mono text-sm text-paper shadow-[8px_8px_0_var(--color-indigo)] sm:p-7">
              <p className="mb-4 text-paper/60">studyos@cloud-web ~ $ ./start-semester</p>
              <Stagger step={450} start={400} variant="left" className="space-y-3">
                {boot.map(([t, ms]) => (
                  <p key={t} className="flex gap-3 text-paper">
                    <span className="text-mint font-bold">✓</span>
                    <span className="flex-1 text-paper">{t}</span>
                    <span className="text-paper/60">{ms}</span>
                  </p>
                ))}
                <p className="flex items-center gap-3 pt-2 text-lemon font-bold">
                  ▸ Ready. Let&apos;s study.<span className="animate-blink inline-block h-4 w-2 bg-lemon" />
                </p>
              </Stagger>
            </div>
          </Reveal>
        </div>
      </section>

      {/* HOW */}
      <section id="how" className="mx-auto max-w-5xl px-5 py-28 text-ink">
        <Reveal variant="up" className="text-center">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-indigo">/ how it works</p>
          <h2 className="mt-3 font-serif text-4xl font-black tracking-tight text-ink md:text-6xl">Three steps to exam-ready.</h2>
        </Reveal>
        <ScrollFill className="mt-16 space-y-14 pl-12 md:pl-0">
          {steps.map((s, i) => (
            <div key={s.n} className="relative md:grid md:grid-cols-2 md:gap-20">
              <span className="absolute -left-12 top-6 grid size-9 place-items-center rounded-full border-2 border-ink bg-white font-mono text-xs font-bold text-ink md:left-1/2 md:-ml-[18px]">{s.n}</span>
              <Reveal variant={i % 2 ? "right" : "left"} className={i % 2 ? "md:col-start-2" : ""}>
                <div className={`rounded-3xl border-2 border-ink p-7 text-ink shadow-[6px_6px_0_var(--color-ink)] ${s.c}`}>
                  <h3 className="font-serif text-2xl font-bold text-ink md:text-3xl">{s.t}</h3>
                  <p className="mt-2 text-ink/85">{s.d}</p>
                </div>
              </Reveal>
            </div>
          ))}
        </ScrollFill>
      </section>

      {/* NOTES */}
      <section className="paper mx-auto max-w-none px-5 py-28 text-ink">
        <Reveal variant="up" className="text-center">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-indigo">/ love</p>
          <h2 className="mt-3 font-serif text-4xl font-black tracking-tight text-ink md:text-6xl">Pinned to every dorm wall.</h2>
        </Reveal>
        <div className="mx-auto mt-16 grid max-w-6xl gap-8 md:grid-cols-3">
          {notes.map((n, i) => (
            <Reveal key={n.n} variant="tilt" delay={i * 150} style={{ ["--r" as string]: n.rot }}>
              <figure className={`relative rounded-md border-2 border-ink p-7 text-ink shadow-[6px_6px_0_var(--color-ink)] ${n.c}`}>
                <span className="absolute -top-3 left-1/2 size-5 -translate-x-1/2 rounded-full border-2 border-ink bg-coral" />
                <blockquote className="font-serif text-xl font-bold leading-snug text-ink">“{n.q}”</blockquote>
                <figcaption className="mt-5 font-mono text-xs font-semibold uppercase tracking-wide text-ink">
                  {n.n} · <span className="text-ink/75">{n.r}</span>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl px-5 pb-28 text-ink">
        <Reveal variant="up" className="text-center">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-indigo">/ faq</p>
          <h2 className="mt-3 font-serif text-4xl font-black tracking-tight text-ink md:text-5xl">Questions, answered.</h2>
        </Reveal>
        <Stagger step={80} className="mt-10 space-y-4">
          {faqs.map((f) => (
            <details key={f.q} className="rounded-2xl border-2 border-ink bg-white px-6 py-5 text-ink shadow-[4px_4px_0_var(--color-ink)]">
              <summary className="flex cursor-pointer items-center justify-between gap-4 text-lg font-bold text-ink">
                {f.q}
                <span className="faq-plus grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-paper text-ink text-xl transition duration-300">+</span>
              </summary>
              <p className="mt-3 text-ink/85">{f.a}</p>
            </details>
          ))}
        </Stagger>
      </section>

      {/* CTA */}
      <section className="px-5 pb-24">
        <Reveal variant="scale">
          <div className="mx-auto max-w-5xl rounded-[2rem] border-2 border-ink bg-lemon p-8 text-center text-ink shadow-[10px_10px_0_var(--color-ink)] md:p-16">
            <h2 className="font-serif text-4xl font-black leading-tight tracking-tight text-ink md:text-6xl">
              Launch your best semester online.
            </h2>
            <div className="mx-auto mt-8 max-w-md">
              <div className="h-5 overflow-hidden rounded-full border-2 border-ink bg-white">
                <div className="bar-fill h-full bg-indigo" />
              </div>
              <p className="mt-2 font-mono text-xs font-semibold uppercase tracking-wider text-ink">
                Setting up your web workspace… ready in seconds
              </p>
            </div>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href="/signup"
                className="rounded-xl border-2 border-ink bg-indigo px-7 py-3.5 font-bold text-white shadow-[5px_5px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[5px_8px_0_var(--color-ink)] cursor-pointer"
              >
                Create Free Account ✦
              </Link>
              <Link
                href="/login"
                className="rounded-xl border-2 border-ink bg-white px-7 py-3.5 font-bold text-ink shadow-[5px_5px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[5px_8px_0_var(--color-ink)] cursor-pointer"
              >
                Log In to Web App
              </Link>
            </div>
            <p className="mt-4 text-xs font-mono uppercase tracking-wider text-ink/75">
              100% Web-Based · No Downloads · Works on Any Device
            </p>
          </div>
        </Reveal>
      </section>

      {/* FOOTER */}
      <Footer />
    </main>
  );
}
