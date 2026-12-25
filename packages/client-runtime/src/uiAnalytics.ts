import type { AppErrorKind } from "@t3tools/contracts/errorTelemetry";
import {
  UI_TRACK_TARGET_PATTERN,
  UI_UNTRACKED_TARGET,
  type ClientTelemetryEvent,
} from "@t3tools/contracts/server";
import { fingerprintError } from "@t3tools/shared/errorFingerprint";

export type UiClickEvent = Extract<ClientTelemetryEvent, { event: "ui.click" }>;
export type AppErrorEvent = Extract<ClientTelemetryEvent, { event: "app.error" }>;

/** A control's track name when it is a code-shaped name, otherwise `untracked`. */
export function uiClickTarget(name: string | null | undefined): string {
  return typeof name === "string" && UI_TRACK_TARGET_PATTERN.test(name)
    ? name
    : UI_UNTRACKED_TARGET;
}

// The same control clicked again within this window is one click: double
// clicks and impatient repeats would otherwise multiply the count.
const REPEAT_WINDOW_MS = 1_000;
const MAX_CLICKS_PER_MINUTE = 60;

/** Decides which clicks are sent: a quick repeat of the last one is not, nor any past the cap. */
export function createUiClickGate(now: () => number = Date.now) {
  let last: { readonly key: string; readonly at: number } | null = null;
  let windowStart = 0;
  let windowCount = 0;
  return (click: UiClickEvent): boolean => {
    const at = now();
    const key = `${click.view} ${click.role} ${click.target}`;
    if (last !== null && last.key === key && at - last.at < REPEAT_WINDOW_MS) return false;
    last = { key, at };
    if (at - windowStart >= 60_000) {
      windowStart = at;
      windowCount = 0;
    }
    if (windowCount >= MAX_CLICKS_PER_MINUTE) return false;
    windowCount += 1;
    return true;
  };
}

// A render or retry loop repeats one error endlessly; each stack is sent once
// per app load, and an app load sends a bounded number in total.
const MAX_ERRORS_PER_PAGE = 20;
// Errors from before the primary environment connects, such as a failed boot.
const MAX_QUEUED_ERRORS = 5;

export function createAppErrorReporter() {
  const seen = new Set<string>();
  let queued: AppErrorEvent[] = [];
  let send: ((event: AppErrorEvent) => void) | null = null;
  return {
    report(error: unknown, kind: AppErrorKind) {
      if (seen.size >= MAX_ERRORS_PER_PAGE) return;
      const event: AppErrorEvent = { event: "app.error", kind, ...fingerprintError(error) };
      if (seen.has(event.stackHash)) return;
      seen.add(event.stackHash);
      if (send !== null) send(event);
      else if (queued.length < MAX_QUEUED_ERRORS) queued.push(event);
    },
    setSender(next: ((event: AppErrorEvent) => void) | null) {
      send = next;
      if (next === null) return;
      const pending = queued;
      queued = [];
      for (const event of pending) next(event);
    },
  };
}
