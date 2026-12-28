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
  left: 0,
  right: 400,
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
  expect(isOverComposer({ x: 200, y }, place)).toBe(over);
});

// The composer's top edge is at 650: on it a task's tab is added to the message, above it closed.
it.each([
  { finger: "up on the composer", path: [770, 690], zone: "composer" },
  { finger: "up to the composer's edge", path: [690, 640, 636, 639], zone: "composer" },
  { finger: "up past the composer", path: [690, 500], zone: "above" },
  { finger: "back down on the composer", path: [500, 690], zone: "composer" },
  { finger: "back down to the tabs", path: [500, 690, 790], zone: "between" },
] as const)("a tab dragged $finger is $zone", ({ path, zone }) => {
  const last = path.reduce<TabDragZone>(
    (was, y) => tabDragZone({ x: 200, y }, PLACE, was),
    "between",
  );
  expect(last).toBe(zone);
});

// Unfolded, the tabs' row (from 710 down) is beside the chat, whose composer ends at x 400.
const BESIDE = { ...PLACE, rowBesideTop: 710 };

it.each([
  {
    finger: "across on the composer",
    path: [
      [600, 750],
      [200, 690],
    ],
    zone: "composer",
  },
  {
    finger: "beside the composer, in the panel",
    path: [
      [600, 750],
      [450, 680],
    ],
    zone: "above",
  },
  {
    finger: "over the chat's messages",
    path: [
      [600, 750],
      [200, 300],
    ],
    zone: "between",
  },
  {
    finger: "up in the panel",
    path: [
      [600, 750],
      [600, 500],
    ],
    zone: "above",
  },
  {
    finger: "up in the panel and back",
    path: [
      [600, 500],
      [600, 750],
    ],
    zone: "between",
  },
  {
    finger: "from the panel on the composer",
    path: [
      [600, 500],
      [390, 690],
    ],
    zone: "composer",
  },
] as const)("in split view a tab dragged $finger is $zone", ({ path, zone }) => {
  const last = path.reduce<TabDragZone>(
    (was, [x, y]) => tabDragZone({ x, y }, BESIDE, was),
    "between",
  );
  expect(last).toBe(zone);
});
