"use client";

import { useState } from "react";
import Link from "next/link";
import { FcGoogle } from "react-icons/fc";
import { useAuth } from "@/context/AuthContext";

export default function SignupPage() {
  const { signup } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "success">("idle");
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("submitting");
    setErrorMessage("");

    try {
      await signup(email, password, name);
      setStatus("success");
    } catch (err: any) {
      setStatus("idle");
      setErrorMessage(err.message || "Something went wrong.");
    }
  };

  return (
    <main className="paper flex min-h-screen flex-col items-center justify-center px-4 py-12 text-ink">
      {/* Brand logo header */}
      <div className="mb-6">
        <Link href="/" className="flex items-center gap-2 font-serif text-2xl font-bold text-ink">
          <span className="animate-spin-slow grid size-8 place-items-center rounded-lg bg-indigo text-sm text-white">✦</span>
          StudyOS
        </Link>
      </div>

      {/* Signup window card */}
      <div className="w-full max-w-md overflow-hidden rounded-2xl border-2 border-ink bg-white text-ink shadow-[8px_8px_0_var(--color-ink)]">
        {/* Titlebar */}
        <div className="flex items-center justify-between border-b-2 border-ink bg-lemon px-4 py-3 text-ink">
          <div className="flex items-center gap-2">
            <span className="size-3 rounded-full border border-ink bg-coral" />
            <span className="size-3 rounded-full border border-ink bg-lemon" />
            <span className="size-3 rounded-full border border-ink bg-mint" />
            <span className="ml-2 font-mono text-xs font-bold uppercase tracking-wider text-ink">
              studyos · create account
            </span>
          </div>
          <Link
            href="/"
            className="grid size-6 place-items-center rounded-lg border border-ink bg-white text-xs font-bold hover:bg-paper cursor-pointer"
            title="Return to home"
          >
            ✕
          </Link>
        </div>

        <div className="p-6 md:p-8">
          {status === "success" ? (
            <div className="py-8 text-center space-y-4">
              <div className="inline-grid size-14 place-items-center rounded-2xl border-2 border-ink bg-mint text-ink text-2xl font-bold">
                ✓
              </div>
              <h2 className="font-serif text-2xl font-bold text-ink">Account Created!</h2>
              <p className="text-sm text-ink/80">
                Opening your StudyOS workspace in your browser…
              </p>
              <div className="mx-auto max-w-xs h-3 overflow-hidden rounded-full border-2 border-ink bg-white">
                <div className="h-full bg-indigo animate-pulse" style={{ width: "100%" }} />
              </div>
              <Link
                href="/"
                className="mt-4 inline-block rounded-xl border-2 border-ink bg-ink px-6 py-2.5 text-xs font-mono font-bold uppercase tracking-wider text-paper hover:bg-ink/90 cursor-pointer"
              >
                Go to Workspace
              </Link>
            </div>
          ) : (
            <>
              <div className="text-center mb-6">
                <h1 className="font-serif text-3xl font-black text-ink">Sign Up Free</h1>
                <p className="mt-1 text-sm text-ink/75">
                  Build plans, flashcards, and study smarter in seconds.
                </p>
              </div>

              {/* Google Button */}
              <button
                type="button"
                onClick={() => {
                  setStatus("submitting");
                  setTimeout(() => setStatus("success"), 900);
                }}
                className="flex w-full items-center justify-center gap-3 rounded-xl border-2 border-ink bg-white text-ink py-3 font-medium shadow-[3px_3px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[3px_5px_0_var(--color-ink)] cursor-pointer"
              >
                <FcGoogle className="size-5" />
                <span className="text-sm font-bold text-ink">Sign up with Google</span>
              </button>

              <div className="relative my-5 text-center text-xs font-mono uppercase tracking-wider text-ink/50">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-ink/20" />
                </div>
                <span className="relative bg-white px-3 text-ink/60">or sign up with email</span>
              </div>

              {/* Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-ink mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Maya Rodriguez"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border-2 border-ink bg-white text-ink placeholder:text-ink/45 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-ink mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="student@university.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border-2 border-ink bg-white text-ink placeholder:text-ink/45 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-ink mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    placeholder="•••••••••••• (min 6 characters)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border-2 border-ink bg-white text-ink placeholder:text-ink/45 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo"
                  />
                </div>

                {errorMessage && (
                  <div className="rounded-xl border-2 border-ink bg-coral/20 px-3 py-2 text-xs font-semibold text-ink">
                    {errorMessage}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={status === "submitting"}
                  className="w-full rounded-xl border-2 border-ink bg-indigo py-3 font-bold text-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[4px_6px_0_var(--color-ink)] cursor-pointer disabled:opacity-50"
                >
                  {status === "submitting" ? "Creating Account…" : "Create Free Account ✦"}
                </button>
              </form>

              <p className="mt-5 text-center text-xs text-ink/75">
                Already have an account?{" "}
                <Link href="/login" className="font-bold underline text-indigo hover:text-ink">
                  Log in
                </Link>
              </p>

              <div className="mt-5 rounded-lg border border-ink/20 bg-paper/80 p-2.5 text-center font-mono text-[10px] text-ink/75">
                ⚡ 100% web-based. Zero downloads or installations.
              </div>
            </>
          )}
        </div>
      </div>

      <div className="mt-6 text-center">
        <Link href="/" className="font-mono text-xs uppercase tracking-wider text-ink/70 hover:text-indigo transition">
          ← Back to Homepage
        </Link>
      </div>
    </main>
  );
}
