import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** WCAG contrast between two `#rrggbb` colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const css = readFileSync("src/app/globals.css", "utf8");
const accents = [...css.matchAll(/^(\.dark )?\[data-app="(\w+)"\] \{ --app-accent: (#\w{6}); --app-tint: (#\w{6}); \}/gm)]
  .map(([, dark, app, accent, tint]) => ({ name: `${app} ${dark ? "dark" : "light"}`, accent, tint, onApp: dark ? "#050506" : "#ffffff" }));

describe("app accents", () => {
  it("has a light and a dark one for each place", () => {
    expect(accents.length).toBeGreaterThanOrEqual(24);
    expect(accents.length % 2).toBe(0);
  });

  it.each(accents)("$name reads as small text on its tint, and under a button's label", ({ accent, tint, onApp }) => {
    expect(contrast(accent, tint)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(accent, onApp)).toBeGreaterThanOrEqual(4.5);
  });

  // Trash and tags are grey on purpose.
  it.each(accents.filter((a) => !/^(trash|tags) /.test(a.name)))("$name is a vivid colour, not a dusty one", ({ accent }) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16));
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeGreaterThanOrEqual(90);
  });
});
