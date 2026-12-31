/// <reference types="vitest/globals" />

/** What opens offline for an address this device has never seen. */

import { readFileSync } from "node:fs";

import { OFFLINE_SHELLS, offlineShellFor } from "@/lib/shared/offline-shells";

it.each([
  ["/tags/2f1c", "/tags/_"],
  ["/notes/abc", "/notes/_"],
  ["/day/2026-12-27", "/day"],
  ["/events/abc", "/events/_"],
  ["/read/abc", "/read/_"],
])("stands %s in with %s", (path, shell) => {
  expect(offlineShellFor(path)).toBe(shell);
});

it.each(["/tags", "/tags/", "/tasks", "/", "/tagsomething/x"])("has no stand-in for %s", (path) => {
  expect(offlineShellFor(path)).toBeNull();
});

it("only names pages the service worker precaches", () => {
  const config = readFileSync("next.config.ts", "utf8");
  const precached = config.slice(config.indexOf("APP_SHELLS"), config.indexOf("];", config.indexOf("APP_SHELLS")));
  expect(OFFLINE_SHELLS.length).toBeGreaterThan(0);
  for (const shell of OFFLINE_SHELLS) expect(precached).toContain(`"${shell}"`);
});
