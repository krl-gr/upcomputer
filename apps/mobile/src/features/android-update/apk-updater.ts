import { requireOptionalNativeModule } from "expo";
import { AppState, Platform } from "react-native";

import type { AndroidApkRelease } from "./android-update-version";

/** modules/t3-apk-updater. Absent on iOS; unsupported in a Google Play build. */
interface T3ApkUpdaterNative {
  isSupported(): boolean;
  canRequestInstalls(): boolean;
  openInstallSettings(): boolean;
  installedVersionCode(): number;
  showPendingInstall(): boolean;
  install(path: string, labels: ApkUpdatedNotificationLabels | null): Promise<string>;
}

/** The notification the new version posts after updating itself, in the app's language. */
export interface ApkUpdatedNotificationLabels {
  readonly title: string;
  readonly body: string;
  readonly channel: string;
}

export type ApkInstallErrorCode =
  | "NOT_SUPPORTED"
  | "INVALID_APK"
  | "NOT_NEWER"
  | "ABORTED"
  | "INSTALL_FAILED";

const native =
  Platform.OS === "android"
    ? requireOptionalNativeModule<T3ApkUpdaterNative>("T3ApkUpdater")
    : null;

export function supportsApkSelfUpdate(): boolean {
  return native?.isSupported() === true;
}

/** Samsung's Auto Blocker can refuse updates from outside its stores, so we name it there. */
export function isSamsungDevice(): boolean {
  return Platform.OS === "android" && /samsung/i.test(Platform.constants.Manufacturer ?? "");
}

export function installedApkVersionCode(): number | null {
  return native ? native.installedVersionCode() : null;
}

/**
 * When Android asks for a tap while the app is in the background it cannot show its screen, so
 * the install waits until this is called once the app is back in front.
 */
export function showPendingApkInstall(): void {
  native?.showPendingInstall();
}

function nextActive(): Promise<void> {
  return new Promise((resolve) => {
    let left = AppState.currentState !== "active";
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        left = true;
        return;
      }
      if (!left) return;
      subscription.remove();
      resolve();
    });
  });
}

/**
 * D4: the first update needs "Install unknown apps" for this app. Opens Android's toggle for our
 * package and resolves, once the user is back, with whether it is now on.
 */
export async function ensureApkInstallPermission(): Promise<boolean> {
  if (!native?.isSupported()) return false;
  if (native.canRequestInstalls()) return true;
  const back = nextActive();
  if (!native.openInstallSettings()) return false;
  await back;
  return native.canRequestInstalls();
}

export interface ApkDownloadOptions {
  readonly onProgress?: (fraction: number) => void;
  readonly signal?: AbortSignal;
  readonly labels?: ApkUpdatedNotificationLabels;
  /** The download is complete and Android takes over. */
  readonly onInstalling?: () => void;
}

/**
 * Downloads the release into the cache and hands it to Android, which installs it with no tap
 * and kills the app; the new version then posts the "updated" notification. Resolves only if
 * the app survives the install, and rejects with an ApkInstallErrorCode as `code` on failure.
 */
export async function downloadAndInstallApk(
  release: AndroidApkRelease,
  options: ApkDownloadOptions = {},
): Promise<void> {
  if (!native?.isSupported()) {
    throw Object.assign(new Error("This build cannot update itself"), { code: "NOT_SUPPORTED" });
  }
  const { Directory, File, Paths } = await import("expo-file-system");
  const directory = new Directory(Paths.cache, "android-update");
  // A finished update leaves its file behind, since the app is killed during the install.
  if (directory.exists) directory.delete();
  directory.create({ intermediates: true });
  const destination = new File(directory, `${release.tag}.apk`);
  const task = File.createDownloadTask(release.url, destination, {
    ...(options.signal ? { signal: options.signal } : {}),
    onProgress: ({ bytesWritten, totalBytes }) => {
      const total = totalBytes > 0 ? totalBytes : release.sizeBytes;
      if (total > 0) options.onProgress?.(Math.min(1, bytesWritten / total));
    },
  });
  try {
    const file = await task.downloadAsync();
    if (file === null) throw new Error("The download stopped");
    options.onInstalling?.();
    await native.install(file.uri, options.labels ?? null);
  } catch (error) {
    if (directory.exists) directory.delete();
    throw error;
  }
}
