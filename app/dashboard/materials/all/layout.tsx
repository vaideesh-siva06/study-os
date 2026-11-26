import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "All Materials",
  description: "Every file you have uploaded to StudyOS.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
