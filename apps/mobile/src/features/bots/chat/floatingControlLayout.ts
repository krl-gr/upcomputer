/**
 * The gap between a phone bot chat's bottom controls: the capsule over the composer, the
 * composer, the bar's buttons and the home indicator or gesture handle. The gap between the side
 * panel's tabs. Regular threads keep it between their capsule and composer too.
 */
export const BOT_CHAT_GAP = 8;

/** The composer's own padding above its capsule, which the gap over it already includes. */
export const COMPOSER_CAPSULE_INSET = 6;

/** The room between the last message and the capsule. */
const MESSAGE_GAP = 10;

/** Where a floating control this tall sits over the composer, and how much of the feed it covers. */
export function floatingControlLayout(height: number) {
  const overlayOffset = height + BOT_CHAT_GAP - COMPOSER_CAPSULE_INSET;
  return { overlayOffset, coverage: overlayOffset + MESSAGE_GAP };
}

/** The composer takes the task a little before the finger reaches it. */
const DROP_SLOP = 12;

/** Where a bot chat's composer is on screen, for telling whether the finger is over it. */
export interface ComposerPlace {
  readonly screenHeight: number;
  /** From the screen's bottom edge up to its top, keyboard closed, with the cards above it. */
  readonly height: number;
  /** The cards above the composer, such as an approval, which take no task. */
  readonly cardsHeight: number;
  /** The room under the composer, for the tabs, which slides under the keyboard. */
  readonly bottomInset: number;
  readonly keyboardHeight: number;
}

export function composerTop(place: ComposerPlace) {
  "worklet";
  const lift = Math.max(0, place.keyboardHeight - place.bottomInset);
  return place.screenHeight - lift - place.height + place.cardsHeight;
}

export function isOverComposer(y: number, place: ComposerPlace) {
  "worklet";
  const bottom = place.screenHeight - Math.max(place.keyboardHeight, place.bottomInset);
  return y > composerTop(place) - DROP_SLOP && y < bottom + DROP_SLOP;
}
