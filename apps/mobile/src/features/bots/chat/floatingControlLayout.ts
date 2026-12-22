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
