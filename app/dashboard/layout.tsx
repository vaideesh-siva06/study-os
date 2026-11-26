import type { Metadata } from "next";
import Sidebar from "@/components/Sidebar";

export const metadata: Metadata = {
  title: { default: "Dashboard", template: "%s | StudyOS" },
  description: "Your StudyOS dashboard: today's focus, upcoming reviews and progress.",
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-paper text-ink">
      <Sidebar />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
