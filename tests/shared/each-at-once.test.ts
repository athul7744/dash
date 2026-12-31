import { describe, expect, it } from "vitest";

import { eachAtOnce } from "@/lib/shared/each-at-once";

const tick = () => new Promise<void>((done) => setTimeout(done, 1));

describe("eachAtOnce", () => {
  it("does every item, starting them in order, never more than the limit at once", async () => {
    const started: number[] = [];
    let running = 0;
    let most = 0;
    await eachAtOnce([1, 2, 3, 4, 5], 2, async (item) => {
      started.push(item);
      most = Math.max(most, ++running);
      await tick();
      running--;
    });
    expect([started, most]).toEqual([[1, 2, 3, 4, 5], 2]);
  });

  it("after a failure starts nothing new, and throws once the rest have ended", async () => {
    const started: number[] = [];
    const ended: number[] = [];
    const run = eachAtOnce([1, 2, 3, 4], 2, async (item) => {
      started.push(item);
      if (item === 1) throw new Error("offline");
      await tick();
      ended.push(item);
    });
    await expect(run).rejects.toThrow("offline");
    expect([started, ended]).toEqual([[1, 2], [2]]);
  });
});
