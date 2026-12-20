import * as Linking from "expo-linking";
import { Platform } from "react-native";

import { rootNavigationRef } from "../../lib/rootNavigation";
import { type AndroidUpdatePhase, resetAndroidUpdate } from "./android-update-store";

/** The host of the dev-only link that sets the update UI to a state, with fake data. */
export const ANDROID_UPDATE_PREVIEW_HOST = "android-update-preview";

const PREVIEW_RELEASE = { version: "0.0.43", sizeMb: 48, apk: null };

const PHASES: ReadonlyArray<AndroidUpdatePhase> = [
  "idle",
  "checking",
  "current",
  "available",
  "downloading",
  "installing",
  "offline",
  "failed",
  "blocked",
];

/**
 * Dev builds only. Opening `<scheme>://android-update-preview?surface=sheet&phase=downloading&progress=0.42`
 * shows that state; `phase=off` hides the feature again. `surface` is `required` (the blocking
 * screen), `sheet` (the optional update) or `settings` (no prompt, for Settings > About).
 * `latest=1` makes "Check for updates" find nothing newer.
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
  const progress = Number(param("progress") ?? (phase === "installing" ? 1 : 0.42));
  resetAndroidUpdate({
    enabled: true,
    phase,
    required: surface === "required",
    release: param("latest") === "1" ? null : PREVIEW_RELEASE,
    progress: Number.isFinite(progress) ? progress : 0,
    postponed: surface === "settings",
    installedVersion: "0.0.42",
  });
  if (surface !== "sheet" || !rootNavigationRef.isReady()) return;
  if (rootNavigationRef.getCurrentRoute()?.name !== "AndroidUpdate") {
    rootNavigationRef.navigate("AndroidUpdate");
  }
}
