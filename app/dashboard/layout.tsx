import { Suspense } from "react";
import type { Metadata } from "next";
import Sidebar from "@/components/Sidebar";

export const metadata: Metadata = {
  title: { default: "Dashboard", template: "%s | StudyOS" },
  description: "Your StudyOS dashboard: today's focus, upcoming reviews and progress.",
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-paper text-ink">
      {/* Suspense: the sidebar reads the URL and dynamic pages read route params at request time, which production prerendering requires to be streamed. */}
      <Suspense fallback={<aside className="hidden w-64 shrink-0 md:block" aria-hidden />}><Sidebar /></Suspense>
      <div className="min-w-0 flex-1"><Suspense fallback={<p className="p-8 font-mono text-xs text-ink/55">Loading…</p>}>{children}</Suspense></div>
    </div>
  );
}
