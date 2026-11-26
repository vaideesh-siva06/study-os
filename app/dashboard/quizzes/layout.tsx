import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Practice Quizzes",
  description: "Take practice quizzes and generate new ones from your materials.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
