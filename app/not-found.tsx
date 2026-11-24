import Link from "next/link";
import type { Metadata } from "next";
import { Float, Marker, Reveal } from "./components/motion";

export const metadata: Metadata = { title: "404 — Page not found · StudyOS" };

export default function NotFound() {
  return (
    <main className="paper relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-5 py-16 text-ink">
      <Link href="/" className="absolute left-5 top-5 flex items-center gap-2 font-serif text-xl font-bold md:left-10 md:top-8">
        <span className="animate-spin-slow grid size-7 place-items-center rounded-lg bg-indigo text-sm text-white">✦</span>
        StudyOS
      </Link>

      {/* floating decorations */}
      <Float speed={0.15} className="absolute left-[8%] top-[22%] hidden md:block">
        <Reveal variant="pop" delay={600} style={{ ["--r" as string]: "-8deg" }}>
          <div className="animate-floaty rounded-md bg-lemon px-4 py-2 font-serif font-bold shadow-[4px_4px_0_var(--color-ink)] ring-2 ring-ink">Where&apos;d the page go?</div>
        </Reveal>
      </Float>
      <Float speed={0.2} className="absolute bottom-[20%] right-[8%] hidden md:block">
        <Reveal variant="pop" delay={800} style={{ ["--r" as string]: "6deg" }}>
          <div className="animate-floaty rounded-md bg-mint px-4 py-2 font-serif font-bold shadow-[4px_4px_0_var(--color-ink)] ring-2 ring-ink">Not on the syllabus ✦</div>
        </Reveal>
      </Float>

      <Reveal variant="scale" className="w-full max-w-xl">
        <div className="overflow-hidden rounded-2xl border-2 border-ink bg-white shadow-[8px_8px_0_var(--color-ink)]">
          <div className="flex items-center gap-1.5 border-b-2 border-ink bg-coral/70 px-3 py-2">
            <i className="size-2.5 rounded-full border border-ink bg-coral" />
            <i className="size-2.5 rounded-full border border-ink bg-lemon" />
            <i className="size-2.5 rounded-full border border-ink bg-mint" />
            <span className="ml-2 font-mono text-[11px] font-semibold uppercase tracking-wider">error.app</span>
          </div>

          <div className="p-8 text-center md:p-12">
            <p className="font-serif text-8xl font-black leading-none tracking-tight md:text-9xl">
              4<span className="inline-block animate-spin-slow text-indigo">✦</span>4
            </p>
            <h1 className="mt-6 font-serif text-3xl font-black md:text-4xl">
              This page <Marker>flunked out.</Marker>
            </h1>
            <p className="mx-auto mt-4 max-w-sm text-ink/70">
              We looked through every slide and PDF, but this page isn&apos;t in your notes. It may have moved, or the link is wrong.
            </p>

            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/" className="rounded-xl border-2 border-ink bg-indigo px-6 py-3 font-bold text-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[4px_7px_0_var(--color-ink)]">
                Back to home
              </Link>
              <Link href="/dashboard" className="rounded-xl border-2 border-ink bg-lemon px-6 py-3 font-bold shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[4px_7px_0_var(--color-ink)]">
                Go to dashboard
              </Link>
            </div>
          </div>
        </div>
        <p className="mt-6 text-center font-mono text-xs uppercase tracking-wider text-ink/50">Error 404 · page not found</p>
      </Reveal>
    </main>
  );
}
