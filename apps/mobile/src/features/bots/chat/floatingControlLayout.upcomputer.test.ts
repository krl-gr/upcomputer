import { expect, it } from "vite-plus/test";

import {
  BOT_CHAT_GAP,
  COMPOSER_CAPSULE_INSET,
  floatingControlLayout,
} from "./floatingControlLayout";

it.each([52, 38.5])("keeps the bar's gap between a %dpt control and the composer", (height) => {
  const { overlayOffset, coverage } = floatingControlLayout(height);
  const controlBottom = overlayOffset - height;
  expect(controlBottom + COMPOSER_CAPSULE_INSET).toBe(BOT_CHAT_GAP);
  // The last message stops short of the control's top edge.
  expect(coverage).toBeGreaterThan(overlayOffset);
});
