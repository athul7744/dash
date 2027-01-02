import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "How Dash works | Dash.",
  icons: { icon: "/icon-guide.svg" },
};

export default function GuideLayout({ children }: { children: React.ReactNode }) {
  return children;
}
