import { beforeEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  permission: vi.fn(async () => true),
  install: vi.fn(
    async (
      _apk: unknown,
      _options: { readonly onInstalling?: () => void; readonly signal?: AbortSignal },
    ): Promise<void> => undefined,
  ),
  navigate: vi.fn(),
  stored: new Map<string, string>(),
}));

vi.mock("./apk-updater", () => ({
  ensureApkInstallPermission: mocks.permission,
  downloadAndInstallApk: mocks.install,
}));
vi.mock("expo-secure-store", () => ({
  getItem: (key: string) => mocks.stored.get(key) ?? null,
  setItem: (key: string, value: string) => mocks.stored.set(key, value),
}));
vi.mock("../../lib/rootNavigation", () => ({
  whenRootNavigationReady: (navigate: () => void) => navigate(),
  rootNavigationRef: { getCurrentRoute: () => ({ name: "Home" }), navigate: mocks.navigate },
}));
vi.mock("../../i18n/messages", () => ({ m: (message: unknown) => String(message) }));

import {
  cancelAndroidUpdateDownload,
  isAndroidUpdatePostponed,
  offerAndroidUpdate,
  postponeAndroidUpdate,
  readAndroidUpdate,
  resetAndroidUpdate,
  startAndroidUpdateDownload,
} from "./android-update-store";

const RELEASE = {
  version: "0.0.43",
  sizeMb: 150,
  apk: { version: "0.0.43", tag: "core-v0.0.43", url: "https://x/a.apk", sizeBytes: 150e6 },
};

async function settle() {
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.stored.clear();
  resetAndroidUpdate({ enabled: true });
});

it("blocks the app only once there is an APK to install", () => {
  offerAndroidUpdate(null, true);
  expect(readAndroidUpdate()).toMatchObject({ required: false, phase: "idle" });
  offerAndroidUpdate(RELEASE, true);
  expect(readAndroidUpdate()).toMatchObject({ required: true, phase: "available" });
});

it("reopens the optional sheet for the install, but not over the required screen", async () => {
  mocks.install.mockImplementation(async (_apk, options) => options.onInstalling?.());
  offerAndroidUpdate(RELEASE, false);
  startAndroidUpdateDownload();
  await settle();
  expect(mocks.navigate).toHaveBeenCalledWith("AndroidUpdate");

  mocks.navigate.mockClear();
  resetAndroidUpdate({ enabled: true });
  offerAndroidUpdate(RELEASE, true);
  startAndroidUpdateDownload();
  await settle();
  expect(mocks.navigate).not.toHaveBeenCalled();
});

it("returns to Update after a cancel or a denied permission, and unblocks on a refused build", async () => {
  offerAndroidUpdate(RELEASE, true);
  mocks.permission.mockResolvedValueOnce(false);
  startAndroidUpdateDownload();
  await settle();
  expect(mocks.install).not.toHaveBeenCalled();
  expect(readAndroidUpdate().phase).toBe("available");

  mocks.install.mockImplementationOnce(
    (_apk, options) =>
      new Promise((_resolve, reject) =>
        options.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
      ),
  );
  startAndroidUpdateDownload();
  await settle();
  expect(readAndroidUpdate().phase).toBe("downloading");
  cancelAndroidUpdateDownload();
  await settle();
  expect(readAndroidUpdate()).toMatchObject({ phase: "available", required: true });

  mocks.install.mockRejectedValueOnce(Object.assign(new Error("old"), { code: "NOT_NEWER" }));
  startAndroidUpdateDownload();
  await settle();
  expect(readAndroidUpdate()).toMatchObject({ phase: "current", required: false, release: null });
});

it("says Android stopped the install instead of offering Update again, and retries from there", async () => {
  offerAndroidUpdate(RELEASE, true);
  mocks.install.mockRejectedValueOnce(Object.assign(new Error("Blocked"), { code: "ABORTED" }));
  startAndroidUpdateDownload();
  await settle();
  expect(readAndroidUpdate()).toMatchObject({ phase: "blocked", required: true, progress: 0 });
  expect(readAndroidUpdate().release).toBe(RELEASE);

  startAndroidUpdateDownload();
  await settle();
  expect(mocks.install).toHaveBeenCalledTimes(2);
  expect(readAndroidUpdate()).toMatchObject({ phase: "current", required: false });
});

it("keeps the optional sheet away for three days after Later", () => {
  const laterAt = Date.UTC(2026, 11, 17);
  vi.useFakeTimers({ now: laterAt });
  offerAndroidUpdate(RELEASE, false);
  postponeAndroidUpdate();
  vi.useRealTimers();
  const threeDays = 3 * 24 * 60 * 60 * 1000;
  expect(isAndroidUpdatePostponed(laterAt + threeDays - 1)).toBe(true);
  expect(isAndroidUpdatePostponed(laterAt + threeDays + 1)).toBe(false);
});
