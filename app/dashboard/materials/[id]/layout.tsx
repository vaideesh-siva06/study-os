import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Material",
  description: "View an uploaded study material.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
