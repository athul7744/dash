import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/powersync/db", () => ({ db: {} }));
vi.mock("@/lib/shared/auth", () => ({ getCurrentUserId: async () => "user-1" }));
vi.mock("@/lib/bookmarks/fetch-metadata", () => ({ fetchBookmarkMetadata: async () => null }));
// Stands in for the picker with a tag already picked, which it shows as a link.
vi.mock("@/components/tags/TagSelector", async () => {
  const { TagPill } = await import("@/components/tags/TagPill");
  return { TagSelector: () => <TagPill tag={{ id: "t1", name: "Study", color: "blue" }} linked /> };
});

import { ToastProvider } from "@/components/toast/ToastProvider";
import { CaptureTriage } from "@/components/capture/CaptureTriage";

it("shows a picked tag as plain text, since following it would lose the capture", () => {
  render(<ToastProvider><CaptureTriage payload={{ title: "", text: "https://example.com/a", url: "" }} mode="page" /></ToastProvider>);
  expect(screen.getByText("Study").closest("a")).toBeNull();
});
