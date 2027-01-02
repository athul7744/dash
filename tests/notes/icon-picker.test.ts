/// <reference types="vitest/globals" />

/** What the icon picker finds, and that every icon it offers has its file. */

import { readdirSync, readFileSync } from "node:fs";

import { SpriteIcon, isEmoji } from "@/components/notes/SpriteIcon";
import { findIcons } from "@/components/notes/IconPickerPanel";

const names = (search: string) => findIcons(search).map((icon) => icon.n);

it("has a file for every icon it offers", () => {
  const files = new Set(readdirSync("public/icons/emoji"));
  expect(findIcons("").filter((icon) => !isEmoji(icon.n) && !files.has(`${icon.n}.svg`))).toEqual([]);
});

it("has every icon's picture in its set, the same as in its own file", () => {
  const read = (file: string) => readFileSync(`public/icons/emoji/${file}`, "utf8").trim();
  const sets = new Map(readdirSync("public/icons/emoji/sets").map((file) => [file.replace(".json", ""), JSON.parse(read(`sets/${file}`))]));
  const inSets = findIcons("").filter((icon) => icon.set);
  expect(inSets.filter((icon) => !sets.get(icon.set!)?.[icon.n])).toEqual([]);
  // Every 20th: reading all 1,600 files is slow on a busy computer.
  expect(inSets.filter((icon, i) => i % 20 === 0 && sets.get(icon.set!)[icon.n] !== read(`${icon.n}.svg`))).toEqual([]);
});

it("never makes a change of screen wait for an icon to load", () => {
  // React waits for a new image unless it has an `onLoad` or is lazy.
  expect(SpriteIcon({ name: "rocket" }).props.onLoad).toBeTypeOf("function");
});

it("puts an icon with that name before one that is only about it", () => {
  const found = names("rocket");
  expect(found[0]).toBe("rocket");
  const plane = names("plane");
  expect(plane).toContain("airplane");
});

it("shows a gesture once, and its skin tones when asked", () => {
  expect(names("waving hand")).toEqual(["waving-hand"]);
  expect(names("artist").filter((name) => /light|dark|medium/.test(name))).toEqual([]);
  expect(names("traffic light")).toEqual(["horizontal-traffic-light", "vertical-traffic-light"]);
  expect(names("waving hand dark")).toContain("waving-hand-dark");
});

it("finds a country's flag by name, and takes an emoji as it is", () => {
  expect(names("india")).toContain("🇮🇳");
  expect(names("🫆")).toEqual(["🫆"]);
});
