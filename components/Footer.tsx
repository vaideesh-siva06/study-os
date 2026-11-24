"use client";

import Link from "next/link";
import { Logo } from "@/components/Navbar";
import { useAuth } from "@/context/AuthContext";

export default function Footer() {
  const { isAuthenticated, logout } = useAuth();

  return (
    <footer className="border-t-2 border-ink bg-ink text-paper">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 font-mono text-xs uppercase tracking-wider md:flex-row text-paper">
        <Logo dark />
        <div className="flex flex-wrap items-center gap-6 text-paper/80">
          {isAuthenticated ? (
            <>
              <Link href="/dashboard" className="hover:text-white transition uppercase">Dashboard</Link>
              <button type="button" onClick={logout} className="hover:text-white transition uppercase cursor-pointer">
                Log Out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="hover:text-white transition uppercase">Log In</Link>
              <Link href="/signup" className="hover:text-white transition uppercase">Sign Up</Link>
            </>
          )}
          <a href="#" className="hover:text-white transition">Privacy</a>
          <a href="#" className="hover:text-white transition">Terms</a>
          <a href="#" className="hover:text-white transition">Contact</a>
        </div>
        <p className="text-paper/60">© 2026 StudyOS · Web Edition</p>
      </div>
    </footer>
  );
}
