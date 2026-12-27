import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { ProductivityRatio } from "@/components/tracker/widgets/ProductivityRatio";

it("keeps the week's hours and productive share in the legend by day", () => {
  const { container } = render(
    <ProductivityRatio
      days={[new Date(2026, 8, 21)]}
      data={new Map(["Work", "Work", "Work", "Scroll"].map((activityName, hour) => [`2026-09-21|0${hour}`, { activityName }]))}
      colorMap={{}}
      categoryMap={{ Work: "productive", Scroll: "rest" }}
      moods={[]}
    />,
  );
  const legend = ["Productive3h (75%)", "Other0h", "Passive1h"];
  for (const entry of legend) expect(container.textContent).toContain(entry);
  fireEvent.click(screen.getByRole("button", { name: "By day" }));
  expect(screen.queryByRole("button", { name: /Productive/ })).toBeNull();
  for (const entry of legend) expect(container.textContent).toContain(entry);
});
