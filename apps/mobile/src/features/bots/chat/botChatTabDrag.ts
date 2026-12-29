import {
  composerTop,
  COMPOSER_CAPSULE_INSET,
  tabDragZone,
  type ComposerPlace,
  type DragPoint,
  type TabDragZone,
} from "./floatingControlLayout";

/** The row's ends, as the composer's sides. */
export const ROW_EDGE = 16;
/** The chat's own tab and "+", which hold the row's ends and never move. */
export const ICON_TAB_WIDTH = 64;
/** The gap at the row's end, before "+"; every other gap is named by the tab after it. */
export const LAST_GAP = "end";

/** A dragged tab keeps this far from the screen's sides, so it stays readable while the row scrolls. */
const SCREEN_EDGE = 16;
/** How far a tab gives when it is pulled past the last place it can take. */
const GIVE = 10;
/** How near an end of the screen the tab scrolls the row, and the speeds in points a second. */
const SCROLL_ZONE = 32;
const SCROLL_DEPTH = 80;
const SCROLL_SLOWEST = 90;
const SCROLL_FASTEST = 560;
/** Below this speed a scroll that is ending has ended. */
const SCROLL_REST = 4;
/** A tab changes places this far past the middle of its neighbour, so a still finger never flickers. */
const SLOT_HOLD = 4;
/** How far up the finger goes before a tab leaves the row, and how far back down it returns. */
const LEAVE_ROW = 28;
const REJOIN_ROW = 18;
/** Out of the row the tab floats this far over the finger, which would hide it. */
const FINGER_GAP = 18;
/** The composer's one row of controls with its padding, which a quoted tab sinks into. */
const COMPOSER_ROW = 60;
/** Critically damped: about 200 ms from one place to the next, with no overshoot. */
const STIFFNESS = 28;

/** How far sideways off a row beside the composer the finger goes before a tab leaves it. */
const LEAVE_SIDE = 12;

/** The row as laid out without a drag: its width and the panel's tabs in order. */
export interface TabRowLayout {
  readonly view: number;
  /** The room the chat's own tab takes before them; none in split view, whose chat is beside. */
  readonly lead: number;
  /** The room "+" takes after them, when it is not an icon tab's own. */
  readonly last?: number;
  readonly ids: ReadonlyArray<string>;
  readonly widths: Readonly<Record<string, number>>;
  /** The tabs the composer takes: a task's own, while it takes quotes. */
  readonly quotable: ReadonlyArray<string>;
}

interface Spring {
  readonly at: number;
  readonly speed: number;
}

/**
 * Let go, a tab lands in the row, sinks into the composer (quoted) or goes in smoke (closed).
 * Landed lasts until the row has the tab in that place, closed until the row no longer has it.
 * Removed then lasts until the room it left has closed.
 */
type TabDragPhase = "held" | "landing" | "quoted" | "closed" | "landed" | "removed";

/**
 * One tab's drag. The tab is drawn over the row at `left`, `top` on the screen, which come from
 * the finger alone: the row scrolls and makes room underneath without ever moving it.
 */
export interface TabDrag {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly phase: TabDragPhase;
  readonly zone: TabDragZone;
  /** Where the finger holds the tab, and where it came down. */
  readonly grab: DragPoint;
  readonly start: DragPoint;
  /** The tab's place among the others when picked up, and the place it would take now. */
  readonly home: number;
  readonly slot: number;
  readonly rowTop: number;
  /** Where the row starts in the window: the screen's side, or the side panel's. */
  readonly rowLeft: number;
  readonly left: number;
  readonly top: number;
  /** What the tab's place follows, and what is left of the way there since that changed. */
  readonly follows: "nothing" | "row" | "finger" | "place" | "composer";
  readonly lagX: Spring;
  readonly lagY: Spring;
  /** The room before each tab, as a share of the dragged tab's width. Together they stay 1. */
  readonly gaps: Readonly<Record<string, Spring>>;
  readonly scroll: number;
  readonly scrollSpeed: number;
  /** The tab's look over the row: how pale it is says that letting go removes it. */
  readonly scale: Spring;
  readonly opacity: Spring;
  readonly pale: Spring;
  /** How much its own place in the row shows while it waits for the tab. */
  readonly ghost: Spring;
}

function still(at: number): Spring {
  "worklet";
  return { at, speed: 0 };
}

/**
 * Linear in its target, so gaps that open and close together always add up to the same room, even
 * when the target changes half way.
 */
function follow(spring: Spring, to: number, seconds: number, rest: number): Spring {
  "worklet";
  const away = spring.at - to;
  if (Math.abs(away) < rest && Math.abs(spring.speed) < rest * STIFFNESS) {
    return spring.at === to && spring.speed === 0 ? spring : still(to);
  }
  const slope = spring.speed + STIFFNESS * away;
  const decay = Math.exp(-STIFFNESS * seconds);
  return {
    at: to + (away + slope * seconds) * decay,
    speed: (slope - STIFFNESS * (away + slope * seconds)) * decay,
  };
}

function widthOf(row: TabRowLayout, id: string) {
  "worklet";
  return row.widths[id] ?? 0;
}

function othersOf(row: TabRowLayout, id: string | null) {
  "worklet";
  return row.ids.filter((other) => other !== id);
}

function totalWidth(row: TabRowLayout, ids: ReadonlyArray<string>) {
  "worklet";
  return ids.reduce((sum, id) => sum + widthOf(row, id), 0);
}

/** Where the panel's tabs start in the row's content, and how far that content scrolls. */
function extent(row: TabRowLayout, tabs: number) {
  "worklet";
  const content = row.lead + (row.last ?? ICON_TAB_WIDTH) + tabs;
  const inset = Math.max(ROW_EDGE, (row.view - content) / 2);
  return {
    first: inset + row.lead,
    maxScroll: Math.max(0, content + 2 * ROW_EDGE - row.view),
  };
}

/** The room the gaps take together, as a share of the dragged tab's width. */
function openShare(gaps: TabDrag["gaps"]) {
  "worklet";
  let share = 0;
  for (const key in gaps) share += gaps[key]!.at;
  return Math.min(1, share);
}

function clamp(value: number, low: number, high: number) {
  "worklet";
  return Math.max(low, Math.min(high, value));
}

/** The scroll nearest to this one that shows a tab whole, clear of the row's ends. */
function scrollShowing(
  row: TabRowLayout,
  left: number,
  width: number,
  scroll: number,
  max: number,
) {
  "worklet";
  return clamp(clamp(scroll, left + width + ROW_EDGE - row.view, left - ROW_EDGE), 0, max);
}

/** The scroll that brings a tab of a row at rest into view. */
export function revealTab(row: TabRowLayout, id: string, scroll: number) {
  const index = row.ids.indexOf(id);
  const { first, maxScroll } = extent(row, totalWidth(row, row.ids));
  if (index === -1) return scrollShowing(row, first - row.lead, row.lead, scroll, maxScroll);
  const left = first + totalWidth(row, row.ids.slice(0, index));
  return scrollShowing(row, left, widthOf(row, id), scroll, maxScroll);
}

/** The place among the others for a tab whose left side is this far along them. */
function slotAt(row: TabRowLayout, others: ReadonlyArray<string>, along: number, slot: number) {
  "worklet";
  let next = 0;
  let before = 0;
  for (let index = 0; index < others.length; index++) {
    const width = widthOf(row, others[index]!);
    const middle = before + width / 2 + (index < slot ? -SLOT_HOLD : SLOT_HOLD);
    if (along > middle) next = index + 1;
    before += width;
  }
  return next;
}

function give(value: number, low: number, high: number) {
  "worklet";
  const inside = clamp(value, low, Math.max(low, high));
  const past = value - inside;
  return inside + Math.sign(past) * GIVE * (1 - Math.exp(-Math.abs(past) / (4 * GIVE)));
}

export function pickUpTab(
  row: TabRowLayout,
  tab: { readonly id: string; readonly height: number; readonly grab: DragPoint },
  start: DragPoint,
  scroll: number,
): TabDrag | null {
  "worklet";
  const home = row.ids.indexOf(tab.id);
  const width = widthOf(row, tab.id);
  if (home === -1 || width === 0) return null;
  const gap = othersOf(row, tab.id)[home] ?? LAST_GAP;
  const left = start.x - tab.grab.x;
  const top = start.y - tab.grab.y;
  const { first } = extent(row, totalWidth(row, row.ids));
  const inRow = first + totalWidth(row, row.ids.slice(0, home)) - scroll;
  return {
    id: tab.id,
    width,
    height: tab.height,
    phase: "held",
    zone: "row",
    grab: tab.grab,
    start,
    home,
    slot: home,
    rowTop: top,
    rowLeft: left - inRow,
    left,
    top,
    follows: "nothing",
    lagX: still(0),
    lagY: still(0),
    gaps: { [gap]: still(1) },
    scroll,
    scrollSpeed: 0,
    scale: still(1),
    opacity: still(1),
    pale: still(0),
    ghost: still(0),
  };
}

/** What letting go does, from where the finger is. A cancelled touch never closes or quotes. */
export function letGoOfTab(drag: TabDrag, row: TabRowLayout, finished: boolean): TabDrag {
  "worklet";
  if (finished && drag.zone === "above") return { ...drag, phase: "closed" };
  if (finished && drag.zone === "composer" && row.quotable.includes(drag.id)) {
    return { ...drag, phase: "quoted" };
  }
  const slot = finished && drag.zone === "row" ? drag.slot : drag.home;
  return { ...drag, phase: "landing", slot };
}

const GAP_REST = 0.002;
const POINT_REST = 0.3;
const LOOK_REST = 0.004;

/** One frame of a drag. Returns the same drag when nothing moved, so a still finger draws nothing. */
export function stepTabDrag(
  drag: TabDrag,
  row: TabRowLayout,
  finger: DragPoint,
  place: ComposerPlace,
  canLeave: boolean,
  seconds: number,
): TabDrag {
  "worklet";
  const { width, height, phase, rowLeft } = drag;
  const held = phase === "held";
  const others = othersOf(row, drag.id);
  const room = totalWidth(row, others);

  let zone = drag.zone;
  if (held) {
    const up = drag.start.y - finger.y;
    const aside = place.rowBesideTop === undefined ? 0 : rowLeft - finger.x;
    const out =
      canLeave &&
      (up > (zone === "row" ? LEAVE_ROW : REJOIN_ROW) || aside > (zone === "row" ? LEAVE_SIDE : 0));
    zone = out ? tabDragZone(finger, place, zone) : "row";
  }
  // A tab about to go leaves no room behind, as in the Dock; anywhere else its place waits.
  const leaving = phase === "removed" || (zone === "above" && (held || phase === "closed"));

  const { first, maxScroll } = extent(row, room + width * openShare(drag.gaps));

  let { scroll, scrollSpeed, slot, follows } = drag;
  let x = drag.left;
  let y = drag.top;
  if (held && zone === "row") {
    follows = "row";
    const free = finger.x - drag.grab.x - rowLeft;
    const pastStart = SCROLL_ZONE - free;
    const pastEnd = free + width - (row.view - SCROLL_ZONE);
    // Only the way the tab was moved: one picked up at an end does not scroll by itself.
    let direction = 0;
    if (pastEnd > 0 && finger.x > drag.start.x && scroll < maxScroll) direction = 1;
    else if (pastStart > 0 && finger.x < drag.start.x && scroll > 0) direction = -1;
    const depth = clamp((direction > 0 ? pastEnd : pastStart) / SCROLL_DEPTH, 0, 1);
    const speed = direction * (SCROLL_SLOWEST + (SCROLL_FASTEST - SCROLL_SLOWEST) * depth * depth);
    scrollSpeed += (speed - scrollSpeed) * (1 - Math.exp(-12 * seconds));
    if (direction === 0 && Math.abs(scrollSpeed) < SCROLL_REST) scrollSpeed = 0;
    scroll = clamp(scroll + scrollSpeed * seconds, 0, maxScroll);
    // The chat's tab and "+" keep their places, so the tab goes no further than next to them.
    const along = give(
      free,
      Math.max(SCREEN_EDGE, first - scroll),
      Math.min(row.view - SCREEN_EDGE - width, first + room - scroll),
    );
    x = rowLeft + along;
    y = drag.rowTop + clamp(finger.y - drag.start.y, -LEAVE_ROW, LEAVE_ROW) / 4;
    slot = slotAt(row, others, along + scroll - first, slot);
  } else {
    scrollSpeed = 0;
    if (held) {
      follows = "finger";
      slot = drag.home;
      x = clamp(
        finger.x - drag.grab.x,
        Math.min(place.left, rowLeft) + SCREEN_EDGE,
        rowLeft + row.view - SCREEN_EDGE - width,
      );
      y = finger.y - height - FINGER_GAP;
    } else if (phase === "landing" || phase === "landed") {
      follows = "place";
      const at = first + totalWidth(row, others.slice(0, slot));
      const shown = scrollShowing(row, at, width, scroll, maxScroll);
      const near = Math.abs(shown - scroll) < POINT_REST;
      scroll = near
        ? shown
        : scroll + (shown - scroll) * (1 - Math.exp((-STIFFNESS / 2) * seconds));
      x = rowLeft + at - shown;
      y = drag.rowTop;
    } else if (phase === "quoted") {
      follows = "composer";
      x = (place.left + place.right - width) / 2;
      y = composerTop(place) + COMPOSER_CAPSULE_INSET + (COMPOSER_ROW - height) / 2;
    } else {
      follows = "nothing";
    }
  }
  let { lagX, lagY } = drag;
  if (follows !== drag.follows) {
    lagX = still(drag.left - x);
    lagY = still(drag.top - y);
  }
  lagX = follow(lagX, 0, seconds, POINT_REST);
  lagY = follow(lagY, 0, seconds, POINT_REST);

  const open = leaving ? null : (others[slot] ?? LAST_GAP);
  let gaps = drag.gaps;
  const step = (key: string) => {
    const gap = drag.gaps[key] ?? still(0);
    const next = follow(gap, key === open ? 1 : 0, seconds, GAP_REST);
    if (next !== gap) gaps = { ...gaps, [key]: next };
  };
  for (const key in drag.gaps) step(key);
  if (open !== null && drag.gaps[open] === undefined) step(open);
  // A row that gets shorter ends at the screen's side, not before it: by the gaps this frame
  // draws, as the last frame's would leave its end short of there while they close.
  scroll = Math.min(scroll, extent(row, room + width * openShare(gaps)).maxScroll);

  const gone = phase === "closed" || phase === "quoted" || phase === "removed";
  // Its place shows once the room for it is there, never over a neighbour still moving aside.
  const roomy = open !== null && (gaps[open]?.at ?? 0) > 0.9;
  const aside = held && zone !== "row" && roomy;
  const scale = follow(
    drag.scale,
    gone ? 0.6 : leaving ? 0.88 : held ? 1.04 : 1,
    seconds,
    LOOK_REST,
  );
  // Quicker than the rest: the smoke covers the tab at once, and the row closes over its place.
  const opacity = follow(drag.opacity, gone ? 0 : 1, 2 * seconds, LOOK_REST);
  const pale = follow(drag.pale, leaving ? 1 : 0, seconds, LOOK_REST);
  const ghost = follow(
    drag.ghost,
    phase === "quoted" ? 1 : aside ? 0.4 : 0,
    leaving ? 5 * seconds : seconds,
    LOOK_REST,
  );

  const left = x + lagX.at;
  const top = y + lagY.at;
  const same =
    zone === drag.zone &&
    slot === drag.slot &&
    follows === drag.follows &&
    left === drag.left &&
    top === drag.top &&
    lagX === drag.lagX &&
    lagY === drag.lagY &&
    gaps === drag.gaps &&
    scroll === drag.scroll &&
    scrollSpeed === drag.scrollSpeed &&
    scale === drag.scale &&
    opacity === drag.opacity &&
    pale === drag.pale &&
    ghost === drag.ghost;
  if (same) return phase === "landing" ? { ...drag, phase: "landed" } : drag;
  return {
    ...drag,
    zone,
    slot,
    left,
    top,
    follows,
    lagX,
    lagY,
    gaps,
    scroll,
    scrollSpeed,
    scale,
    opacity,
    pale,
    ghost,
  };
}
