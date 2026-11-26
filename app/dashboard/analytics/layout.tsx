import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Analytics",
  description: "Track your quiz accuracy and learning progress.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
