import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Settings",
  description: "Manage your StudyOS account and preferences.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
