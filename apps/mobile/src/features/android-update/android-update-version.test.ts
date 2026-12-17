import { describe, expect, it } from "vite-plus/test";

import {
  type AndroidUpdateTarget,
  type GitHubRelease,
  androidApkUrl,
  androidReleaseTag,
  androidUpdateTarget,
  apkBuildNumberUpperBound,
  chooseAndroidRelease,
  findAndroidUpdateRelease,
} from "./android-update-version";

const NIGHTLY_788 = "0.0.43-nightly.20261216.788";
const NIGHTLY_790 = "0.0.43-nightly.20261218.790";

describe("androidUpdateTarget", () => {
  it.each([
    ["0.0.42", ["0.0.43"], "required", "0.0.43"],
    ["0.0.42", [NIGHTLY_788], "required", NIGHTLY_788],
    ["0.0.42-nightly.20261202.785", [NIGHTLY_788], "required", NIGHTLY_788],
    [NIGHTLY_788, [NIGHTLY_790], "optional", NIGHTLY_790],
    // The stable of the same release is newer than its nightlies, and moves the phone to Stable.
    [NIGHTLY_788, ["0.0.43"], "optional", "0.0.43"],
  ])("%s against %j is %s", (app, computers, need, version) => {
    expect(androidUpdateTarget(app, computers)).toMatchObject({ need, version });
  });

  it.each([
    ["0.0.43", ["0.0.43"]],
    ["0.0.43", [NIGHTLY_790]],
    [NIGHTLY_790, [NIGHTLY_788]],
    ["0.0.43", ["0.0.42"]],
    ["0.0.42", []],
    ["0.0.42", ["0.0.43-preview.20261216.1", "not a version"]],
    ["not a version", ["0.0.43"]],
  ])("%s against %j needs no update", (app, computers) => {
    expect(androidUpdateTarget(app, computers)).toBeNull();
  });

  it("follows the newest of several computers", () => {
    expect(androidUpdateTarget("0.0.41", ["0.0.42", NIGHTLY_790, "0.0.41"])).toEqual({
      need: "required",
      version: NIGHTLY_790,
      track: "nightly",
    });
  });
});

describe("release tags", () => {
  it("names stable and nightly releases as the release workflow tags them", () => {
    expect(androidReleaseTag("0.0.43")).toBe("core-v0.0.43");
    expect(androidReleaseTag(NIGHTLY_788)).toBe(`v${NIGHTLY_788}`);
    expect(androidReleaseTag("0.0.43-preview.20261216.1")).toBeNull();
    expect(androidApkUrl("core-v0.0.43")).toBe(
      "https://github.com/krl-gr/upcomputer/releases/download/core-v0.0.43/Up.computer-android.apk",
    );
  });

  it("bounds a build's versionCode by its upload time", () => {
    expect(apkBuildNumberUpperBound("2026-01-01T00:01:30Z")).toBe(1);
    expect(apkBuildNumberUpperBound("garbage")).toBeNull();
  });
});

function release(
  tag: string,
  uploadedAt = "2026-12-20T00:00:00Z",
  extra: Partial<GitHubRelease> = {},
) {
  return {
    tag_name: tag,
    assets: [{ name: "Up.computer-android.apk", size: 150_000_000, created_at: uploadedAt }],
    ...extra,
  } satisfies GitHubRelease;
}

const NIGHTLY_TARGET: AndroidUpdateTarget = {
  need: "optional",
  version: NIGHTLY_790,
  track: "nightly",
};
const INSTALLED_788 = {
  version: NIGHTLY_788,
  versionCode: apkBuildNumberUpperBound("2026-12-16T12:00:00Z"),
};

describe("chooseAndroidRelease", () => {
  it("installs exactly the computer's release", () => {
    const releases = [
      release("v0.0.43-nightly.20261219.791"),
      release(`v${NIGHTLY_790}`),
      release("core-v0.0.42"),
    ];
    expect(chooseAndroidRelease(releases, NIGHTLY_TARGET, INSTALLED_788)).toEqual({
      version: NIGHTLY_790,
      tag: `v${NIGHTLY_790}`,
      url: androidApkUrl(`v${NIGHTLY_790}`),
      sizeBytes: 150_000_000,
    });
  });

  it("takes the newest release of the same track when the computer's tag is gone", () => {
    const releases = [
      release("core-v0.0.43"),
      release("v0.0.43-nightly.20261219.791", "2026-12-20T00:00:00Z", { draft: true }),
      release("v0.0.43-nightly.20261218.789"),
      release("v0.0.43-nightly.20261219.792", "2026-12-20T00:00:00Z", { assets: [] }),
      release("v0.0.29"),
    ];
    expect(chooseAndroidRelease(releases, NIGHTLY_TARGET, INSTALLED_788)?.tag).toBe(
      "v0.0.43-nightly.20261218.789",
    );
  });

  it("refuses a build that is not newer than the installed one", () => {
    // A newer version, but uploaded before the installed build was made: Android would refuse it.
    const builtEarlier = release(`v${NIGHTLY_790}`, "2026-12-16T11:00:00Z");
    expect(chooseAndroidRelease([builtEarlier], NIGHTLY_TARGET, INSTALLED_788)).toBeNull();
    expect(
      chooseAndroidRelease([builtEarlier], NIGHTLY_TARGET, {
        version: NIGHTLY_788,
        versionCode: null,
      }),
    ).not.toBeNull();
    // The exact release exists but is not newer: no fallback to another build.
    expect(
      chooseAndroidRelease(
        [release(`v${NIGHTLY_790}`), release("v0.0.44-nightly.20261230.800")],
        NIGHTLY_TARGET,
        { version: NIGHTLY_790, versionCode: null },
      ),
    ).toBeNull();
  });
});

describe("findAndroidUpdateRelease", () => {
  function fakeFetch(routes: Record<string, { status: number; body?: unknown }>) {
    const requested: string[] = [];
    const fetchImpl = (async (input: string) => {
      requested.push(input);
      const route = routes[input] ?? { status: 404 };
      return new Response(JSON.stringify(route.body ?? {}), { status: route.status });
    }) as typeof fetch;
    return { fetchImpl, requested };
  }
  const api = "https://api.github.com/repos/krl-gr/upcomputer/releases";

  it("reads the computer's tag first", async () => {
    const { fetchImpl, requested } = fakeFetch({
      [`${api}/tags/v${NIGHTLY_790}`]: { status: 200, body: release(`v${NIGHTLY_790}`) },
    });
    expect(
      (await findAndroidUpdateRelease(NIGHTLY_TARGET, INSTALLED_788, fetchImpl))?.version,
    ).toBe(NIGHTLY_790);
    expect(requested).toEqual([`${api}/tags/v${NIGHTLY_790}`]);
  });

  it("falls back to the release list when the tag is gone, and reports GitHub errors", async () => {
    const { fetchImpl } = fakeFetch({
      [`${api}?per_page=100`]: { status: 200, body: [release("v0.0.43-nightly.20261218.789")] },
    });
    expect((await findAndroidUpdateRelease(NIGHTLY_TARGET, INSTALLED_788, fetchImpl))?.tag).toBe(
      "v0.0.43-nightly.20261218.789",
    );
    const failing = fakeFetch({ [`${api}/tags/v${NIGHTLY_790}`]: { status: 403 } });
    await expect(
      findAndroidUpdateRelease(NIGHTLY_TARGET, INSTALLED_788, failing.fetchImpl),
    ).rejects.toThrow(/403/);
  });
});
