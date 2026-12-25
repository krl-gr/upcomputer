import { expect, it } from "vite-plus/test";

import {
  BOT_CHAT_GAP,
  COMPOSER_CAPSULE_INSET,
  floatingControlLayout,
  gapOverComposer,
  isOverComposer,
  tabDragZone,
  type TabDragZone,
} from "./floatingControlLayout";

it.each([52, 38.5])("keeps the bar's gap between a %dpt control and the composer", (height) => {
  const { overlayOffset, coverage } = floatingControlLayout(height);
  const controlBottom = overlayOffset - height;
  expect(controlBottom + COMPOSER_CAPSULE_INSET).toBe(BOT_CHAT_GAP);
  // The last message stops short of the control's top edge.
  expect(coverage).toBeGreaterThan(overlayOffset);
});

// The composer's own padding is part of the gap. A card over the composer has none.
it.each([
  { over: "the composer", cardsHeight: 0, padding: COMPOSER_CAPSULE_INSET },
  { over: "a card on it", cardsHeight: 120, padding: 0 },
])("keeps the bar's gap between an open artifact and $over", ({ cardsHeight, padding }) => {
  expect(gapOverComposer(cardsHeight) + padding).toBe(BOT_CHAT_GAP);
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

// The composer's top edge is at 650: on it a task's tab is added to the message, above it closed.
it.each([
  { finger: "up on the composer", path: [770, 690], zone: "composer" },
  { finger: "up to the composer's edge", path: [690, 640, 636, 639], zone: "composer" },
  { finger: "up past the composer", path: [690, 500], zone: "above" },
  { finger: "back down on the composer", path: [500, 690], zone: "composer" },
  { finger: "back down to the tabs", path: [500, 690, 790], zone: "between" },
] as const)("a tab dragged $finger is $zone", ({ path, zone }) => {
  const last = path.reduce<TabDragZone>((was, y) => tabDragZone(y, PLACE, was), "between");
  expect(last).toBe(zone);
});
