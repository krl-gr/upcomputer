import type * as Electron from "electron";

type ThrottledContents = Pick<Electron.WebContents, "setBackgroundThrottling">;

const holds = new WeakMap<ThrottledContents, Set<string>>();

export const isBackgroundThrottlingHeldOff = (contents: ThrottledContents) =>
  (holds.get(contents)?.size ?? 0) > 0;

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
  if (reasons.size > 0 !== wasHeld) contents.setBackgroundThrottling(wasHeld);
}
