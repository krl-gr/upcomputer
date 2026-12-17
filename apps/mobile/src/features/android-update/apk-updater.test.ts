import { beforeEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => {
  const appStateListeners = new Set<(state: string) => void>();
  return {
    appStateListeners,
    native: {
      isSupported: vi.fn(() => true),
      canRequestInstalls: vi.fn(() => false),
      openInstallSettings: vi.fn(() => true),
      installedVersionCode: vi.fn(() => 482_000),
      install: vi.fn(async (_path: string, _labels: unknown) => "installed"),
    },
    download: vi.fn(async () => ({ uri: "file:///cache/android-update/v1.apk" })),
    progress: undefined as
      | undefined
      | ((data: { bytesWritten: number; totalBytes: number }) => void),
    deleted: vi.fn(),
  };
});

vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  AppState: {
    currentState: "active",
    addEventListener: (_event: string, listener: (state: string) => void) => {
      mocks.appStateListeners.add(listener);
      return { remove: () => mocks.appStateListeners.delete(listener) };
    },
  },
}));

vi.mock("expo", () => ({ requireOptionalNativeModule: () => mocks.native }));

vi.mock("expo-file-system", () => ({
  Paths: { cache: "cache" },
  Directory: class {
    exists = true;
    delete = mocks.deleted;
    create() {}
  },
  // A constructor with a static method, like expo-file-system's File.
  File: Object.assign(function File() {}, {
    createDownloadTask(
      _url: string,
      _destination: unknown,
      options: { onProgress: typeof mocks.progress },
    ) {
      mocks.progress = options.onProgress;
      return { downloadAsync: mocks.download };
    },
  }),
}));

import { downloadAndInstallApk, ensureApkInstallPermission } from "./apk-updater";

function setAppState(state: string) {
  for (const listener of Array.from(mocks.appStateListeners)) listener(state);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.appStateListeners.clear();
});

// D4: the toggle for our package opens once, and the update goes on when the user comes back.
it("opens Android's install toggle and reads it again once the user is back", async () => {
  const granted = ensureApkInstallPermission();
  expect(mocks.native.openInstallSettings).toHaveBeenCalledOnce();
  mocks.native.canRequestInstalls.mockReturnValue(true);
  setAppState("active");
  setAppState("background");
  setAppState("active");
  expect(await granted).toBe(true);
  expect(mocks.appStateListeners.size).toBe(0);

  expect(await ensureApkInstallPermission()).toBe(true);
  expect(mocks.native.openInstallSettings).toHaveBeenCalledOnce();
});

it("downloads with progress, hands the file to Android and cleans up a failed install", async () => {
  const progress: number[] = [];
  const release = {
    version: "0.0.43",
    tag: "core-v0.0.43",
    url: "https://x/a.apk",
    sizeBytes: 200,
  };
  mocks.download.mockImplementationOnce(async () => {
    mocks.progress?.({ bytesWritten: 50, totalBytes: 0 });
    mocks.progress?.({ bytesWritten: 100, totalBytes: 100 });
    return { uri: "file:///cache/android-update/core-v0.0.43.apk" };
  });
  const labels = { title: "Up.computer updated", body: "Tap to open", channel: "App updates" };
  await downloadAndInstallApk(release, { onProgress: (value) => progress.push(value), labels });
  expect(progress).toEqual([0.25, 1]);
  expect(mocks.native.install).toHaveBeenCalledWith(
    "file:///cache/android-update/core-v0.0.43.apk",
    labels,
  );

  mocks.deleted.mockClear();
  mocks.native.install.mockRejectedValueOnce(
    Object.assign(new Error("old"), { code: "NOT_NEWER" }),
  );
  await expect(downloadAndInstallApk(release)).rejects.toMatchObject({ code: "NOT_NEWER" });
  // Once for the stale download before starting, once for the refused file.
  expect(mocks.deleted).toHaveBeenCalledTimes(2);
});
