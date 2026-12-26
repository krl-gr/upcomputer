import { expect, it } from "vite-plus/test";

import { openedPanes } from "./inspector-panes";

it("keeps the last three web pages on screen mounted and every other pane", () => {
  const panes = ["tasks", "a", "b", "c", "d"].map((key) => ({
    key,
    heavy: key !== "tasks",
    render: () => null,
  }));
  const visit = (...keys: ReadonlyArray<string>) =>
    keys.reduce<ReadonlySet<string>>((opened, key) => openedPanes(opened, key, panes), new Set());

  expect([...visit("tasks", "a", "b", "c", "d")]).toEqual(["tasks", "b", "c", "d"]);
  // Coming back to a page counts, so the one left longest ago goes, not the one opened first.
  expect([...visit("a", "b", "c", "a", "tasks", "d")]).toEqual(["c", "a", "tasks", "d"]);
  const steady = visit("a", "tasks");
  expect(openedPanes(steady, "a", panes)).toBe(steady);
});
