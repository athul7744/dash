import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LogsSection } from "@/components/settings/LogsSection";
import { getRecentLogs, logger, LOG_LIMIT, setLogViewerEnabled } from "@/lib/shared/logger";

describe("Logs in Settings", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    setLogViewerEnabled(false);
  });

  it("keeps nothing until it is switched on, then shows what came after", async () => {
    render(<LogsSection />);
    logger.info("before");
    expect(screen.queryByText("View logs")).toBeNull();

    fireEvent.click(screen.getByRole("switch", { name: "Keep logs" }));
    expect(localStorage.getItem("keep-logs")).toBe("on");
    logger.info("after");
    fireEvent.click(screen.getByText("View logs"));
    expect(await screen.findByText("after")).toBeTruthy();
    expect(screen.queryByText("before")).toBeNull();
  });

  it("remembers the choice at the next start", async () => {
    setLogViewerEnabled(true);
    vi.resetModules();
    expect((await import("@/lib/shared/logger")).isLogViewerEnabled()).toBe(true);
  });

  it("holds only the newest, and drops them all when switched off", () => {
    setLogViewerEnabled(true);
    for (let i = 0; i < LOG_LIMIT + 5; i += 1) logger.info(`line ${i}`);
    expect(getRecentLogs()).toHaveLength(LOG_LIMIT);
    expect(getRecentLogs()[0].message).toBe(`line ${LOG_LIMIT + 4}`);
    setLogViewerEnabled(false);
    expect(getRecentLogs()).toHaveLength(0);
  });
});
