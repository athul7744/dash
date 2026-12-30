import { getMoveOptions } from "@/components/notes/block-context-menu-options";

it("keeps all four moves in place, and greys the ones that can't be made", () => {
  const state = (options: ReturnType<typeof getMoveOptions>) => options.map((o) => `${o.id}${o.disabled ? " off" : ""}`);
  expect(state(getMoveOptions({}))).toEqual(["move-up off", "move-down off", "indent off", "outdent off"]);
  expect(state(getMoveOptions({ canMoveUp: true, canOutdent: true }))).toEqual(["move-up", "move-down off", "indent off", "outdent"]);
});
