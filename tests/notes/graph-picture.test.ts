/// <reference types="vitest/globals" />

import { findNodes, fitCamera, LABEL_GAP, LABEL_HEIGHT, pickLabels, type Spot } from "@/lib/notes/graph";

const SIZE = { width: 400, height: 600 };

describe("fitCamera", () => {
  it("shows every node and name, clear of what covers the edges", () => {
    const spots: Spot[] = [{ x: -500, y: 0, r: 10, label: 150 }, { x: 500, y: 40, r: 20, label: 150 }, { x: 0, y: 900, r: 6, label: 150 }];
    const { x, y, k } = fitCamera(spots, SIZE, 2, { right: 50, bottom: 60 })!;
    for (const spot of spots) {
      expect(spot.x * k + x - 75).toBeGreaterThanOrEqual(0);
      expect(spot.x * k + x + 75).toBeLessThanOrEqual(SIZE.width - 50);
      expect((spot.y - spot.r) * k + y).toBeGreaterThanOrEqual(0);
      expect((spot.y + spot.r) * k + y + LABEL_GAP + LABEL_HEIGHT).toBeLessThanOrEqual(SIZE.height - 60);
    }
  });

  it("zooms a small graph no further than the limit, and has no view of nothing", () => {
    expect(fitCamera([{ x: 0, y: 0, r: 10 }], SIZE, 1.4)!.k).toBe(1.4);
    expect(fitCamera([], SIZE, 2)).toBeNull();
  });
});

describe("pickLabels", () => {
  const camera = { x: 0, y: 0, k: 1 };
  const spot = (id: string, x: number, y: number, r = 10) => ({ id, x, y, r, label: 80 });

  it("never lays one name over another", () => {
    const spots = Array.from({ length: 200 }, (_, i) => spot(String(i), (i * 37) % 400, (i * 91) % 600, 3));
    const boxes = [...pickLabels(spots, camera, SIZE)].map(([id, side]) => {
      const { x, y, r } = spots[Number(id)];
      return { x, top: side === "below" ? y + r + LABEL_GAP : y - r - LABEL_GAP - LABEL_HEIGHT };
    });
    expect(boxes.length).toBeGreaterThan(20);
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(Math.abs(a.x - b.x) >= 80 || Math.abs(a.top - b.top) >= LABEL_HEIGHT).toBe(true);
  });

  it("gives the room to the first, moves a name over its node, and names more as you zoom in", () => {
    const spots = [spot("hub", 100, 100), spot("beside", 130, 100), spot("third", 160, 100)];
    expect([...pickLabels(spots, camera, SIZE)]).toEqual([["hub", "below"], ["beside", "above"]]);
    expect(pickLabels(spots, { x: -200, y: -200, k: 3 }, SIZE).size).toBe(3);
  });

  it("names a hub in a crowd of small nodes", () => {
    const crowd = [spot("hub", 200, 200, 27), ...Array.from({ length: 12 }, (_, i) => spot(`s${i}`, 145 + i * 10, i % 2 ? 238 : 162, 8))];
    expect(pickLabels(crowd, camera, SIZE).has("hub")).toBe(true);
  });

  it("draws no more than it is told, and none off the screen", () => {
    const row = [0, 1, 2, 3].map((i) => spot(String(i), 60 + i * 90, 100));
    expect(pickLabels(row, camera, SIZE, [], 2).size).toBe(2);
    expect(pickLabels([spot("out", -50, 100), spot("edge", 10, 100)], camera, SIZE).size).toBe(0);
  });
});

it("finds names that start with the words first, then the most linked", () => {
  const nodes = [{ title: "The boat", degree: 9 }, { title: "Boat list", degree: 1 }, { title: "Boat walk", degree: 4 }, { title: "Garden", degree: 5 }];
  expect(findNodes(nodes, " BOAT ").map((node) => node.title)).toEqual(["Boat walk", "Boat list", "The boat"]);
  expect(findNodes(nodes, " ")).toEqual([]);
});
