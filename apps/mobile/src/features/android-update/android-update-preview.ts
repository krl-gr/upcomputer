import * as Linking from "expo-linking";
import { Platform } from "react-native";

import { rootNavigationRef } from "../../lib/rootNavigation";
import {
  type AndroidUpdateLaunchSurface,
  type AndroidUpdatePhase,
  resetAndroidUpdate,
} from "./android-update-store";

/** The host of the dev-only link that sets the update UI to a state, with fake data. */
export const ANDROID_UPDATE_PREVIEW_HOST = "android-update-preview";

const PREVIEW_RELEASE = {
  version: "0.0.43",
  sizeMb: 48,
  notes: ["Chats open faster on slow connections.", "Voice messages no longer cut off early."],
};

const PHASES: ReadonlyArray<AndroidUpdatePhase> = [
  "idle",
  "checking",
  "current",
  "available",
  "downloading",
  "ready",
  "permission",
  "offline",
  "failed",
];

/**
 * Dev builds only. Opening `<scheme>://android-update-preview?surface=card&phase=downloading&progress=0.42`
 * shows that state; `phase=off` hides the feature again. `surface` is `card`, `sheet` or
 * `settings` (no launch prompt, for Settings > About). `latest=1` makes "Check for updates"
 * find nothing newer.
 */
export function installAndroidUpdatePreview(): void {
  if (!__DEV__ || Platform.OS !== "android") return;
  Linking.addEventListener("url", ({ url }) => applyAndroidUpdatePreview(url));
  void Linking.getInitialURL().then((url) => {
    if (url) applyAndroidUpdatePreview(url);
  });
}

function applyAndroidUpdatePreview(url: string): void {
  if (!url.includes(`://${ANDROID_UPDATE_PREVIEW_HOST}`)) return;
  const params = Linking.parse(url).queryParams ?? {};
  const param = (name: string) => {
    const value = params[name];
    return typeof value === "string" ? value : undefined;
  };
  const phase = PHASES.find((candidate) => candidate === param("phase"));
  if (phase === undefined) {
    resetAndroidUpdate();
    return;
  }
  const surface = param("surface");
  const launchSurface: AndroidUpdateLaunchSurface = surface === "sheet" ? "sheet" : "card";
  const progress = Number(param("progress") ?? (phase === "ready" ? 1 : 0.42));
  resetAndroidUpdate({
    enabled: true,
    phase,
    launchSurface,
    release: param("latest") === "1" ? null : PREVIEW_RELEASE,
    progress: Number.isFinite(progress) ? progress : 0,
    postponed: surface === "settings",
    canInstallPackages: param("allowed") === "1",
    installedVersion: "0.0.42",
  });
  const showsSheet = surface === "sheet" || phase === "permission";
  if (!showsSheet || !rootNavigationRef.isReady()) return;
  if (rootNavigationRef.getCurrentRoute()?.name !== "AndroidUpdate") {
    rootNavigationRef.navigate("AndroidUpdate");
  }
}
