import type * as Electron from "electron";

import { WINDOW_HIDDEN_STATE_CHANNEL } from "../ipc/channels.ts";

type ThrottledContents = Pick<
  Electron.WebContents,
  "setBackgroundThrottling" | "mainFrame" | "send"
>;

const holds = new WeakMap<ThrottledContents, Set<string>>();
const toldHidden = new WeakSet<ThrottledContents>();

export const isBackgroundThrottlingHeldOff = (contents: ThrottledContents) =>
  (holds.get(contents)?.size ?? 0) > 0;

/** Reading the state of a crashed page's frame throws. */
const pageVisibility = ({ mainFrame }: ThrottledContents) =>
  mainFrame.isDestroyed() ? undefined : mainFrame.visibilityState;

/**
 * Keeps a hidden page running while `reason` needs it. Chromium has one throttling switch per
 * page, so each feature holds it by name and throttling returns when the last hold is released.
 */
export function holdBackgroundThrottlingOff(
  contents: ThrottledContents,
  reason: "frame-capture" | "thread-popouts" | "driven-guest" | `driven-guest:${number}`,
  held: boolean,
): void {
  const reasons = holds.get(contents) ?? new Set<string>();
  holds.set(contents, reasons);
  const wasHeld = reasons.size > 0;
  if (held) reasons.add(reason);
  else reasons.delete(reason);
  const throttled = reasons.size === 0;
  if (throttled !== wasHeld) return;
  // An unthrottled page reads as visible, so a hidden one is told first that nobody came back.
  if (!throttled && pageVisibility(contents) === "hidden") {
    toldHidden.add(contents);
    contents.send(WINDOW_HIDDEN_STATE_CHANNEL, true);
  }
  contents.setBackgroundThrottling(throttled);
  // Still visible once throttled: the window came into view during the hold.
  if (throttled && toldHidden.delete(contents) && pageVisibility(contents) === "visible") {
    contents.send(WINDOW_HIDDEN_STATE_CHANNEL, false);
  }
}
