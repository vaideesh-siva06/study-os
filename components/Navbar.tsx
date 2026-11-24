"use client";

import Link from "next/link";
import { useAuth } from "@/context/AuthContext";

export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <Link href="/" className={`flex items-center gap-2 font-serif text-xl font-bold ${dark ? "text-paper" : "text-ink"}`}>
      <span className="animate-spin-slow grid size-7 place-items-center rounded-lg bg-indigo text-sm text-white">✦</span>
      StudyOS
    </Link>
  );
}

export default function Navbar() {
  const { isAuthenticated, logout } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b-2 border-ink bg-paper/85 text-ink backdrop-blur">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
        <div className="flex items-center gap-8">
          <Logo />
          <div className="hidden gap-6 font-mono text-xs font-semibold uppercase tracking-wider text-ink/80 md:flex">
            <a href="/#apps" className="hover:text-indigo transition">Apps</a>
            <a href="/#boot" className="hover:text-indigo transition">Boot</a>
            <a href="/#how" className="hover:text-indigo transition">How</a>
            <a href="/#faq" className="hover:text-indigo transition">FAQ</a>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {isAuthenticated ? (
            <>
              <Link
                href="/dashboard"
                className="font-mono text-xs font-bold uppercase tracking-wider text-ink hover:text-indigo px-3 py-1.5 transition"
              >
                Dashboard
              </Link>
              <button
                type="button"
                onClick={logout}
                className="rounded-full border-2 border-ink bg-white px-4 py-1.5 text-sm font-bold text-ink shadow-[2px_2px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[2px_4px_0_var(--color-ink)] cursor-pointer"
              >
                Log Out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="font-mono text-xs font-bold uppercase tracking-wider text-ink hover:text-indigo px-3 py-1.5 transition"
              >
                Log In
              </Link>
              <Link
                href="/signup"
                className="rounded-full border-2 border-ink bg-lemon px-4 py-1.5 text-sm font-bold text-ink shadow-[3px_3px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[3px_5px_0_var(--color-ink)] cursor-pointer"
              >
                Sign Up Free
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
