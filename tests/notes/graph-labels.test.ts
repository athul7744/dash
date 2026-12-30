/// <reference types="vitest/globals" />

import { forceLink, forceManyBody, forceSimulation, forceX, forceY } from "d3-force";

import { forceLabels, labelWidth, type SimNode } from "@/components/notes/graph/useForceSimulation";

it("keeps the names on a note's small graph clear of each other", () => {
  const titles = ["Harbour plan", "Feature check 9067", "Buy rope", "A very long title that is cut short", "Tide times"];
  const nodes = titles.map((title, i) => ({ id: String(i), title, degree: 1, x: 100 + i, y: 100 })) as unknown as SimNode[];
  const links = titles.slice(1).map((_, i) => ({ source: "0", target: String(i + 1) }));
  forceSimulation(nodes)
    .force("charge", forceManyBody().strength(-170))
    .force("link", forceLink<SimNode, { source: string; target: string }>(links).id((node) => node.id).distance(51).strength(0.5))
    .force("x", forceX(100).strength(0.09))
    .force("y", forceY(100).strength(0.09))
    .force("labels", forceLabels())
    .stop()
    .tick(300);

  for (const [i, a] of nodes.entries()) {
    for (const b of nodes.slice(i + 1)) {
      // A line of text and its node, with a little give.
      const apart = Math.abs(a.x! - b.x!) >= (labelWidth(a) + labelWidth(b)) / 2 - 8 || Math.abs(a.y! - b.y!) >= 34;
      expect(apart, `${a.title} and ${b.title}`).toBe(true);
    }
  }
});
