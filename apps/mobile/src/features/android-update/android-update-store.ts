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
  | "ready"
  /** The one-time explanation before Android's "Allow from this source" screen. */
  | "permission"
  | "offline"
  | "failed";

/** How the app tells the user at launch: a card in the chats list, or a bottom sheet. */
export type AndroidUpdateLaunchSurface = "card" | "sheet";

export interface AndroidUpdateRelease {
  readonly version: string;
  readonly sizeMb: number;
  /** One or two short lines of what is new. */
  readonly notes: ReadonlyArray<string>;
}

export interface AndroidUpdateState {
  /** False until a source of updates is wired in; every surface renders nothing while false. */
  readonly enabled: boolean;
  readonly phase: AndroidUpdatePhase;
  readonly launchSurface: AndroidUpdateLaunchSurface;
  readonly release: AndroidUpdateRelease | null;
  /** 0 to 1 while downloading. */
  readonly progress: number;
  /** "Later" hides the launch prompt; Settings still offers the update. */
  readonly postponed: boolean;
  readonly canInstallPackages: boolean;
  /** Stands in for the installed version in previews, so mockups read as a real release. */
  readonly installedVersion: string | null;
}

const INITIAL_STATE: AndroidUpdateState = {
  enabled: false,
  phase: "idle",
  launchSurface: "card",
  release: null,
  progress: 0,
  postponed: false,
  canInstallPackages: false,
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
    setAndroidUpdate({ phase: "ready", progress: 1 });
  }, 220);
}

export function cancelAndroidUpdateDownload(): void {
  stopTimers();
  setAndroidUpdate({ phase: "available", progress: 0 });
}

/** Hands the downloaded APK to Android. The first time, the permission is explained first. */
export function installAndroidUpdate(): void {
  if (state.phase !== "ready") return;
  if (!state.canInstallPackages) setAndroidUpdate({ phase: "permission" });
}

export function continueAndroidUpdatePermission(): void {
  setAndroidUpdate({ phase: "ready", canInstallPackages: true });
}

export function postponeAndroidUpdate(): void {
  setAndroidUpdate({
    postponed: true,
    phase: state.phase === "permission" ? "ready" : state.phase,
  });
}
