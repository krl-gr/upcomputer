import { expect, it } from "vite-plus/test";

import { duoSidebarItemsWidth } from "./duoSidebarBar";

const phoneWidth = (buttons: number) => 32 + 44 * buttons;

it("keeps the sidebar's title clear of the Duo's header buttons", () => {
  // Tasks: + and Filters start 180 points into the 304-point sidebar; the title starts at 20.
  expect(20 + 304 - duoSidebarItemsWidth(phoneWidth(2))).toBeLessThan(180);
  // Settings: Back pushes the title to 80, and the filter button starts at 235.
  expect(80 + 304 - duoSidebarItemsWidth(phoneWidth(2))).toBeLessThan(235);
  // The 137-point wordmark still fits beside two buttons.
  expect(304 - duoSidebarItemsWidth(phoneWidth(2))).toBeGreaterThan(137);
});
