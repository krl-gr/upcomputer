/**
 * The gap between a phone bot chat's bottom controls: the capsule over the composer, the
 * composer, the bar's buttons and the home indicator or gesture handle. The gap between the side
 * panel's tabs. Regular threads keep it between their capsule and composer too.
 */
export const BOT_CHAT_GAP = 8;

/** The corners of a phone bot chat's composer, and of the card a panel's page sits in over it. */
export const BOT_CHAT_COMPOSER_RADIUS = 30;

/** The composer's own padding above its capsule, which the gap over it already includes. */
export const COMPOSER_CAPSULE_INSET = 6;

/** The room between the last message and the capsule. */
const MESSAGE_GAP = 10;

/** Where a floating control this tall sits over the composer, and how much of the feed it covers. */
export function floatingControlLayout(height: number) {
  const overlayOffset = height + BOT_CHAT_GAP - COMPOSER_CAPSULE_INSET;
  return { overlayOffset, coverage: overlayOffset + MESSAGE_GAP };
}

/**
 * What to add to the composer's height for a gap over it. The composer's own padding is part of the
 * gap; the cards over it, such as an approval, have none.
 */
export function gapOverComposer(cardsHeight: number) {
  "worklet";
  return cardsHeight > 0 ? BOT_CHAT_GAP : BOT_CHAT_GAP - COMPOSER_CAPSULE_INSET;
}

/** The composer takes the task a little before the finger reaches it. */
const DROP_SLOP = 12;

/** Where the finger is, in the window. */
export interface DragPoint {
  readonly x: number;
  readonly y: number;
}

/** Where a chat's composer is on screen, for telling whether the finger is over it. */
export interface ComposerPlace {
  /** Its sides: the screen's, or in split view those of the chat's column beside the panel. */
  readonly left: number;
  readonly right: number;
  readonly screenHeight: number;
  /** From the screen's bottom edge up to its top, keyboard closed, with the cards above it. */
  readonly height: number;
  /** The cards above the composer, such as an approval, which take no task. */
  readonly cardsHeight: number;
  /** The room under the composer, for the tabs, which slides under the keyboard. */
  readonly bottomInset: number;
  readonly keyboardHeight: number;
  /** In split view the tabs' row lies beside the composer, not under it: where the row starts. */
  readonly rowBesideTop?: number | undefined;
}

export function composerTop(place: ComposerPlace) {
  "worklet";
  const lift = Math.max(0, place.keyboardHeight - place.bottomInset);
  return place.screenHeight - lift - place.height + place.cardsHeight;
}

export function isOverComposer({ x, y }: DragPoint, place: ComposerPlace) {
  "worklet";
  if (x < place.left || x > place.right) return false;
  const bottom = place.screenHeight - Math.max(place.keyboardHeight, place.bottomInset);
  return y > composerTop(place) - DROP_SLOP && y < bottom + DROP_SLOP;
}

/**
 * Where a dragged tab is: in its row, on the composer, above it, or between the two. In split
 * view "above" is up in the panel, over the row, and the chat over the composer is "between".
 */
export type TabDragZone = "row" | "between" | "composer" | "above";

/** How much further up than the composer's own edge a tab goes before letting go closes it. */
const ABOVE_HOLD = 10;

/**
 * Where a tab that has left its row is. On the way up the composer's edge holds on a little, so a
 * finger resting there never changes between adding the task and closing its tab.
 */
export function tabDragZone(
  finger: DragPoint,
  place: ComposerPlace,
  was: TabDragZone,
): TabDragZone {
  "worklet";
  const beside = place.rowBesideTop;
  if (beside !== undefined && finger.x <= place.right) {
    return isOverComposer(finger, place) ? "composer" : "between";
  }
  const edge = (beside ?? composerTop(place)) - DROP_SLOP;
  if (finger.y <= (was === "above" ? edge : edge - ABOVE_HOLD)) return "above";
  const onEdge = beside === undefined && finger.y <= edge;
  return onEdge || isOverComposer(finger, place) ? "composer" : "between";
}
