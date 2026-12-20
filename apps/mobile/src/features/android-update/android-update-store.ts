import * as SecureStore from "expo-secure-store";
import { getMessages, msg } from "gt-react-native";
import { useSyncExternalStore } from "react";

import { rootNavigationRef, whenRootNavigationReady } from "../../lib/rootNavigation";
import { downloadAndInstallApk, ensureApkInstallPermission } from "./apk-updater";
import type { AndroidApkRelease } from "./android-update-version";

/**
 * What every Android update surface reads. android-update-check.ts fills it from the computers'
 * versions in release builds; the dev preview (android-update-preview.ts) sets it by hand.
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
  | "failed"
  /**
   * Android cancelled the install without installing: the user dismissed its confirmation, or
   * something on the phone (Samsung's Auto Blocker) refused it. Android does not say which.
   */
  | "blocked";

export interface AndroidUpdateRelease {
  readonly version: string;
  readonly sizeMb: number;
  /** The APK to install. Null in the dev preview, whose actions only walk the states. */
  readonly apk: AndroidApkRelease | null;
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

// Task-cb6766f6 D1 B: after "Later" the optional sheet stays away this long, then shows at launch.
const POSTPONE_MS = 3 * 24 * 60 * 60 * 1000;
const POSTPONED_UNTIL_KEY = "upcomputer.android-update.postponed-until.v1";

let state = INITIAL_STATE;
const listeners = new Set<() => void>();
let downloadTimer: ReturnType<typeof setInterval> | undefined;
let settleTimer: ReturnType<typeof setTimeout> | undefined;
let activeDownload: AbortController | null = null;
/** Looks the update up again; resolves with whether one is available. Null in the dev preview. */
let checker: (() => Promise<boolean>) | null = null;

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

function isBusy(): boolean {
  return state.phase === "downloading" || state.phase === "installing" || activeDownload !== null;
}

export function setAndroidUpdateChecker(next: () => Promise<boolean>): () => void {
  checker = next;
  return () => {
    if (checker === next) checker = null;
  };
}

/** What the latest check found. A download or install in progress keeps its own release. */
export function offerAndroidUpdate(release: AndroidUpdateRelease | null, required: boolean): void {
  if (isBusy()) return;
  const keepsPhase = state.phase === "checking" || state.phase === "current";
  setAndroidUpdate({
    release,
    required: release !== null && required,
    phase: release
      ? state.phase === "checking"
        ? "checking"
        : "available"
      : keepsPhase
        ? state.phase
        : "idle",
    postponed: isAndroidUpdatePostponed(),
  });
}

export function isAndroidUpdatePostponed(now = Date.now()): boolean {
  try {
    return Number(SecureStore.getItem(POSTPONED_UNTIL_KEY) ?? 0) > now;
  } catch {
    return false;
  }
}

/** The optional update sheet, over whatever screen is open. */
export function presentAndroidUpdateSheet(): void {
  whenRootNavigationReady(() => {
    if (rootNavigationRef.getCurrentRoute()?.name !== "AndroidUpdate") {
      rootNavigationRef.navigate("AndroidUpdate");
    }
  });
}

export function checkForAndroidUpdate(): void {
  if (!state.enabled || state.phase === "checking" || isBusy()) return;
  stopTimers();
  setAndroidUpdate({ phase: "checking" });
  if (checker === null) {
    settleTimer = setTimeout(() => {
      setAndroidUpdate({ phase: state.release ? "available" : "current", postponed: false });
    }, 1400);
    return;
  }
  checker().then(
    (found) => setAndroidUpdate({ phase: found ? "available" : "current" }),
    () => setAndroidUpdate({ phase: "offline" }),
  );
}

/** Downloads, then installs with no further tap; Android replaces the app and closes it. */
export function startAndroidUpdateDownload(): void {
  const release = state.release;
  if (!state.enabled || release === null || isBusy()) return;
  if (release.apk === null) {
    walkPreviewDownload();
    return;
  }
  void downloadAndInstall(release.apk);
}

async function downloadAndInstall(apk: AndroidApkRelease): Promise<void> {
  const download = new AbortController();
  activeDownload = download;
  try {
    // D4: the first update opens Android's "Allow from this source"; it goes on once that is on.
    if (!(await ensureApkInstallPermission())) return;
    setAndroidUpdate({ phase: "downloading", progress: 0, postponed: false });
    const m = await getMessages();
    await downloadAndInstallApk(apk, {
      signal: download.signal,
      labels: {
        title: m(msg`${{ product: "Up.computer" }} updated`),
        body: m(msg`Tap to open`),
        channel: m(msg`App updates`),
      },
      onProgress: (progress) => {
        if (!download.signal.aborted) setAndroidUpdate({ progress });
      },
      onInstalling: () => {
        setAndroidUpdate({ phase: "installing", progress: 1 });
        // Task-cb6766f6 D2 B: a download swiped away goes on unseen; the sheet returns for the restart.
        if (!state.required) presentAndroidUpdateSheet();
      },
    });
    // Android normally closes the app as it replaces it, so this is the rare case it did not.
    setAndroidUpdate({ phase: "current", release: null, required: false, progress: 0 });
  } catch (error) {
    const code = (error as { readonly code?: unknown } | null)?.code;
    if (download.signal.aborted) {
      setAndroidUpdate({ phase: "available", progress: 0 });
    } else if (code === "ABORTED") {
      // Task-b173c0de D1 A: going back to "Update" here looped silently when Auto Blocker was on.
      setAndroidUpdate({ phase: "blocked", progress: 0 });
    } else if (code === "NOT_NEWER") {
      // The release is older than what is installed after all, so there is nothing to install.
      setAndroidUpdate({ phase: "current", release: null, required: false, progress: 0 });
    } else {
      setAndroidUpdate({ phase: "failed", progress: 0 });
    }
  } finally {
    if (activeDownload === download) activeDownload = null;
  }
}

/** The dev preview has no APK, so its download only walks the states. */
function walkPreviewDownload(): void {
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
  if (activeDownload !== null) {
    activeDownload.abort();
    return;
  }
  setAndroidUpdate({ phase: "available", progress: 0 });
}

export function postponeAndroidUpdate(): void {
  if (state.required) return;
  setAndroidUpdate({ postponed: true });
  if (state.release?.apk == null) return;
  try {
    SecureStore.setItem(POSTPONED_UNTIL_KEY, String(Date.now() + POSTPONE_MS));
  } catch {
    // Without storage the sheet comes back at the next launch instead.
  }
}
