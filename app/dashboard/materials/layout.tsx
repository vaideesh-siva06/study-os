import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Study Materials",
  description: "Upload and manage the notes, slides and PDFs StudyOS studies from.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
