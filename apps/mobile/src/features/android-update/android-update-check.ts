import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import Constants from "expo-constants";
import { AppState, Platform } from "react-native";

import { environmentCatalog } from "../../connection/catalog";
import { appAtomRegistry } from "../../state/atom-registry";
import { describeOutdatedServer, environmentServerConfigsAtom } from "../../state/server";
import {
  installedApkVersionCode,
  showPendingApkInstall,
  supportsApkSelfUpdate,
} from "./apk-updater";
import {
  type AndroidUpdateTarget,
  androidUpdateTarget,
  androidUpdateTrackOf,
  findAndroidUpdateRelease,
} from "./android-update-version";
import {
  isAndroidUpdatePostponed,
  offerAndroidUpdate,
  presentAndroidUpdateSheet,
  readAndroidUpdate,
  setAndroidUpdate,
  setAndroidUpdateChecker,
} from "./android-update-store";

// GitHub allows 60 unauthenticated requests an hour; a lookup that found nothing waits this long.
const RETRY_LOOKUP_MS = 10 * 60_000;

/**
 * Release builds of the GitHub APK only: follows the versions of the computers this phone uses
 * and offers the matching APK (D1, D2 on task-f6794cfd). A Google Play build has no install
 * permissions, so supportsApkSelfUpdate() keeps this off there.
 */
export function installAndroidUpdates(): () => void {
  const appVersion = Constants.expoConfig?.version;
  if (
    Platform.OS !== "android" ||
    __DEV__ ||
    appVersion === undefined ||
    androidUpdateTrackOf(appVersion) === null ||
    !supportsApkSelfUpdate()
  ) {
    return () => undefined;
  }

  // A computer this app is too old for refuses the session but still describes itself.
  const blocked = new Map<
    EnvironmentId,
    { readonly reason: string; readonly version: string | null }
  >();
  let lookupKey: string | null = null;
  let lookupFound = false;
  let lookedUpAt = 0;
  let lookupCount = 0;
  const presented = new Set<string>();

  const computerVersions = () => [
    ...Array.from(
      appAtomRegistry.get(environmentServerConfigsAtom).values(),
      (config) => config.environment.serverVersion,
    ),
    ...Array.from(blocked.values()).flatMap((entry) => (entry.version ? [entry.version] : [])),
  ];

  const describeBlocked = async (retryUnknown: boolean): Promise<void> => {
    const entries = appAtomRegistry.get(environmentCatalog.catalogValueAtom).entries;
    for (const environmentId of blocked.keys()) {
      if (!entries.has(environmentId)) blocked.delete(environmentId);
    }
    const descriptions: Array<Promise<void>> = [];
    for (const [environmentId, entry] of entries) {
      const reason = entry.enabled ? entry.unsupportedReason : undefined;
      if (reason === undefined) {
        blocked.delete(environmentId);
        continue;
      }
      const known = blocked.get(environmentId);
      if (known?.reason === reason && (known.version !== null || !retryUnknown)) continue;
      blocked.set(environmentId, { reason, version: null });
      descriptions.push(
        runAtomCommand(appAtomRegistry, describeOutdatedServer, environmentId, {
          reportFailure: false,
        }).then((result) => {
          if (AsyncResult.isSuccess(result) && blocked.get(environmentId)?.reason === reason) {
            blocked.set(environmentId, { reason, version: result.value.serverVersion });
          }
        }),
      );
    }
    await Promise.all(descriptions);
  };

  const lookUp = async (target: AndroidUpdateTarget, manual: boolean): Promise<boolean> => {
    const count = ++lookupCount;
    lookedUpAt = Date.now();
    const release = await findAndroidUpdateRelease(target, {
      version: appVersion,
      versionCode: installedApkVersionCode(),
    }).catch((error: unknown) => {
      if (count === lookupCount) lookupFound = false;
      throw error;
    });
    if (count !== lookupCount) return readAndroidUpdate().release !== null;
    lookupFound = release !== null;
    // With no APK to install yet (still uploading, or no such release), nothing blocks the app.
    offerAndroidUpdate(
      release && {
        version: release.version,
        sizeMb: Math.max(1, Math.round(release.sizeBytes / 1_000_000)),
        apk: release,
      },
      target.need === "required",
    );
    if (
      release !== null &&
      target.need === "optional" &&
      !manual &&
      !presented.has(release.version) &&
      !isAndroidUpdatePostponed()
    ) {
      presented.add(release.version);
      presentAndroidUpdateSheet();
    }
    return release !== null;
  };

  const evaluate = async (options: { readonly force: boolean; readonly manual: boolean }) => {
    const target = androidUpdateTarget(appVersion, computerVersions());
    const key = target === null ? null : `${target.need}:${target.version}`;
    if (!options.force && key === lookupKey) return lookupFound;
    lookupKey = key;
    if (target === null) {
      lookupCount += 1;
      lookupFound = false;
      offerAndroidUpdate(null, false);
      return false;
    }
    return lookUp(target, options.manual);
  };

  const refresh = (retryUnknown: boolean) => {
    const stale = !lookupFound && Date.now() - lookedUpAt > RETRY_LOOKUP_MS;
    void evaluate({ force: false, manual: false }).catch(() => undefined);
    void describeBlocked(retryUnknown)
      .then(() => evaluate({ force: retryUnknown && stale && lookupKey !== null, manual: false }))
      .catch(() => undefined);
  };

  setAndroidUpdate({ enabled: true });
  const disposers = [
    setAndroidUpdateChecker(async () => {
      await describeBlocked(true);
      return evaluate({ force: true, manual: true });
    }),
    appAtomRegistry.subscribe(environmentServerConfigsAtom, () => refresh(false), {
      immediate: true,
    }),
    appAtomRegistry.subscribe(environmentCatalog.catalogValueAtom, () => refresh(false)),
  ];
  const appState = AppState.addEventListener("change", (next) => {
    if (next !== "active") return;
    if (readAndroidUpdate().phase === "installing") showPendingApkInstall();
    refresh(true);
  });
  return () => {
    appState.remove();
    for (const dispose of disposers) dispose();
  };
}
