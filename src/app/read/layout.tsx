import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Read | Dash.",
  icons: { icon: "/icon-bookmarks.svg" },
};

export default function ReadLayout({ children }: { children: React.ReactNode }) {
  return children;
}
