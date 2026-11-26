import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Flashcards",
  description: "Study flashcard sets or generate new ones from your materials.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
