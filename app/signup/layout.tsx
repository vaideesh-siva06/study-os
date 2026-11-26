import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign up",
  description: "Create a free StudyOS account.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
