import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "AI Tutor",
  description: "Ask your AI tutor anything about your study materials.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
