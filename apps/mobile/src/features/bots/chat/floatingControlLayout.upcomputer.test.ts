import { expect, it } from "vite-plus/test";

import {
  BOT_CHAT_GAP,
  COMPOSER_CAPSULE_INSET,
  floatingControlLayout,
  isOverComposer,
} from "./floatingControlLayout";

it.each([52, 38.5])("keeps the bar's gap between a %dpt control and the composer", (height) => {
  const { overlayOffset, coverage } = floatingControlLayout(height);
  const controlBottom = overlayOffset - height;
  expect(controlBottom + COMPOSER_CAPSULE_INSET).toBe(BOT_CHAT_GAP);
  // The last message stops short of the control's top edge.
  expect(coverage).toBeGreaterThan(overlayOffset);
});

const PLACE = {
  screenHeight: 800,
  height: 150,
  cardsHeight: 0,
  bottomInset: 80,
  keyboardHeight: 0,
};

it.each([
  { finger: "on the composer", y: 690, place: PLACE, over: true },
  { finger: "in the panel above it", y: 500, place: PLACE, over: false },
  { finger: "on the tabs under it", y: 770, place: PLACE, over: false },
  {
    finger: "on an approval above it",
    y: 500,
    place: { ...PLACE, height: 400, cardsHeight: 250 },
    over: false,
  },
  {
    finger: "on the composer over the keyboard",
    y: 450,
    place: { ...PLACE, keyboardHeight: 330 },
    over: true,
  },
])("a task let go $finger: quoted $over", ({ y, place, over }) => {
  expect(isOverComposer(y, place)).toBe(over);
});
