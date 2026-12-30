/// <reference types="vitest/globals" />

/** The editor's menus stay in the part of the window that no bar or keyboard covers. */

import { createElement } from "react";
import { render } from "@testing-library/react";

import { AnchoredMenu, menuBounds, placeMenu } from "@/components/notes/editor/menu-position";

const bounds = { left: 8, right: 382, top: 100, bottom: 400 };
const at = (top: number, left = 20) => ({ left, top, bottom: top + 20 });

describe("placeMenu", () => {
  it("opens under the caret when it fits", () => {
    expect(placeMenu({ width: 200, height: 100 }, at(150), bounds)).toMatchObject({ left: 20, top: 176 });
  });

  it("goes over the caret when the app bar or keyboard is in the way", () => {
    expect(placeMenu({ width: 200, height: 100 }, at(350), bounds).top).toBe(244);
  });

  it("takes the roomier side and cuts its height when neither fits", () => {
    const placed = placeMenu({ width: 200, height: 600 }, at(300), bounds);
    expect(placed.top).toBe(100);
    expect(placed.maxHeight).toBe(194);
  });

  it("moves over its line, whole, when it may and neither side has the room", () => {
    const placed = placeMenu({ width: 200, height: 250 }, at(300), bounds, "above", true);
    expect(placed.top).toBeGreaterThanOrEqual(100);
    expect(placed.top + 250).toBeLessThanOrEqual(400);
    expect(placed.maxHeight).toBeGreaterThanOrEqual(250);
    expect(placeMenu({ width: 200, height: 100 }, at(300), bounds, "above", true).top).toBe(194);
  });

  it("keeps both edges on the screen", () => {
    expect(placeMenu({ width: 200, height: 50 }, at(150, 360), bounds).left).toBe(182);
    expect(placeMenu({ width: 370, height: 50 }, at(150, -5), bounds).left).toBe(8);
  });

  it("prefers the side it is told to", () => {
    expect(placeMenu({ width: 200, height: 40 }, at(200), bounds, "above").top).toBe(154);
    expect(placeMenu({ width: 200, height: 40 }, at(110), bounds, "above").top).toBe(136);
  });
});

describe("menuBounds", () => {
  it("leaves out the note's top bar and the app bar", () => {
    const bar = (attribute: string, value: string, top: number, height: number) => {
      const element = document.createElement("div");
      element.setAttribute(attribute, value);
      element.getBoundingClientRect = () => new DOMRect(0, top, 390, height);
      document.body.appendChild(element);
    };
    bar("data-notes-phone-bar", "", 0, 86);
    // Hidden at this width: it has no size, and mustn't count.
    bar("data-notes-chrome-bar", "", 500, 0);
    bar("data-slot", "app-bar", 700, 56);
    expect(menuBounds()).toMatchObject({ top: 94, bottom: 692 });
    document.body.replaceChildren();
  });
});

describe("AnchoredMenu", () => {
  it("is as tall as its list, up to its limit in pixels", () => {
    const tall = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900);
    const at = { left: 20, top: 40, bottom: 60 };
    const height = (props: object) => parseFloat((render(createElement(AnchoredMenu, { anchor: at, ...props })).container.firstElementChild as HTMLElement).style.maxHeight);
    expect(height({ maxHeight: 320 })).toBe(320);
    // Without one, all the room under the caret.
    expect(height({})).toBe(window.innerHeight - 8 - 60 - 6);
    tall.mockRestore();
  });
});
