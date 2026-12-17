import { useSyncExternalStore } from "react";

/**
 * What every Android update surface reads. Design phase: nothing checks, downloads or installs
 * yet. Only the dev preview (android-update-preview.ts) sets the state, and the actions below
 * walk the same states with a timer so the flow can be tapped through on a device.
 */
export type AndroidUpdatePhase =
  | "idle"
  | "checking"
  | "current"
  | "available"
  | "downloading"
  /** The download is done and Android is installing it; the app restarts on the new version. */
  | "installing"
  | "offline"
  | "failed";

export interface AndroidUpdateRelease {
  readonly version: string;
  readonly sizeMb: number;
}

export interface AndroidUpdateState {
  /** False until a source of updates is wired in; every surface renders nothing while false. */
  readonly enabled: boolean;
  readonly phase: AndroidUpdatePhase;
  /** The app is too old for the computer it talks to, so the update screen blocks the app. */
  readonly required: boolean;
  readonly release: AndroidUpdateRelease | null;
  /** 0 to 1 while downloading. */
  readonly progress: number;
  /** "Later" hides the launch prompt; Settings still offers the update. */
  readonly postponed: boolean;
  /** Stands in for the installed version in previews, so mockups read as a real release. */
  readonly installedVersion: string | null;
}

const INITIAL_STATE: AndroidUpdateState = {
  enabled: false,
  phase: "idle",
  required: false,
  release: null,
  progress: 0,
  postponed: false,
  installedVersion: null,
};

let state = INITIAL_STATE;
const listeners = new Set<() => void>();
let downloadTimer: ReturnType<typeof setInterval> | undefined;
let settleTimer: ReturnType<typeof setTimeout> | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function stopTimers() {
  if (downloadTimer !== undefined) clearInterval(downloadTimer);
  if (settleTimer !== undefined) clearTimeout(settleTimer);
  downloadTimer = undefined;
  settleTimer = undefined;
}

export function readAndroidUpdate(): AndroidUpdateState {
  return state;
}

export function setAndroidUpdate(patch: Partial<AndroidUpdateState>): void {
  state = { ...state, ...patch };
  for (const listener of Array.from(listeners)) listener();
}

/** Replaces the whole state, stopping any stand-in timer. */
export function resetAndroidUpdate(next: Partial<AndroidUpdateState> = {}): void {
  stopTimers();
  state = { ...INITIAL_STATE, ...next };
  for (const listener of Array.from(listeners)) listener();
}

export function useAndroidUpdate(): AndroidUpdateState {
  return useSyncExternalStore(subscribe, readAndroidUpdate, readAndroidUpdate);
}

export function downloadedMb(update: AndroidUpdateState): number {
  return Math.round((update.release?.sizeMb ?? 0) * update.progress);
}

export function checkForAndroidUpdate(): void {
  if (!state.enabled || state.phase === "checking" || state.phase === "downloading") return;
  stopTimers();
  setAndroidUpdate({ phase: "checking" });
  settleTimer = setTimeout(() => {
    setAndroidUpdate({ phase: state.release ? "available" : "current", postponed: false });
  }, 1400);
}

/**
 * Downloads, then installs with no further tap. The stand-in stops at "installing", where the
 * real app is replaced and restarts.
 */
export function startAndroidUpdateDownload(): void {
  if (!state.enabled || !state.release) return;
  stopTimers();
  setAndroidUpdate({ phase: "downloading", progress: 0, postponed: false });
  downloadTimer = setInterval(() => {
    const progress = Math.min(1, state.progress + 0.04);
    if (progress < 1) {
      setAndroidUpdate({ progress });
      return;
    }
    stopTimers();
    setAndroidUpdate({ phase: "installing", progress: 1 });
  }, 220);
}

export function cancelAndroidUpdateDownload(): void {
  stopTimers();
  setAndroidUpdate({ phase: "available", progress: 0 });
}

export function postponeAndroidUpdate(): void {
  if (state.required) return;
  setAndroidUpdate({ postponed: true });
}
