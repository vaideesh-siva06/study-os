import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Study Guides",
  description: "Open, annotate and create AI-written study guides.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
