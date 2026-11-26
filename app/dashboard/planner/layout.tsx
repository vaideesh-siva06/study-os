import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Planner",
  description: "Plan study sessions and link them to guides, quizzes and flashcards.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
