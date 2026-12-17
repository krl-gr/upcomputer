import { cliReleaseChannelOf } from "@t3tools/shared/cliRelease";
import { compareSemverVersions, parseSemver } from "@t3tools/shared/semver";
import { UPCOMPUTER_UPDATE_REPOSITORY } from "@t3tools/shared/upcomputerIdentity";

/**
 * Which APK the Android app should move to, from the versions of the computers it talks to
 * (user decisions D1 and D2 on task-f6794cfd). The phone follows the newest computer exactly:
 * a newer release X.Y.Z there makes the update required, a newer build of the same X.Y.Z
 * (another nightly, or the stable of a nightly) makes it optional.
 */
export type AndroidUpdateTrack = "stable" | "nightly";

export interface AndroidUpdateTarget {
  readonly need: "required" | "optional";
  readonly version: string;
  readonly track: AndroidUpdateTrack;
}

export interface AndroidUpdateRelease {
  readonly version: string;
  readonly tag: string;
  readonly url: string;
  readonly sizeBytes: number;
}

export const ANDROID_APK_ASSET_NAME = "Up.computer-android.apk";

// .github/scripts/mobile-build-version.cjs: versionCode is minutes since this instant at build time.
const BUILD_NUMBER_EPOCH_MS = Date.UTC(2026, 0, 1);

/** Stable or nightly; preview builds and anything unparseable have no APK track. */
export function androidUpdateTrackOf(version: string): AndroidUpdateTrack | null {
  if (parseSemver(version) === null) return null;
  const channel = cliReleaseChannelOf(version);
  if (channel === "nightly") return "nightly";
  if (channel === "stable" && parseSemver(version)?.prerelease.length === 0) return "stable";
  return null;
}

function releaseCore(version: string): string {
  const parsed = parseSemver(version);
  return parsed ? `${parsed.major}.${parsed.minor}.${parsed.patch}` : version;
}

/** With several computers on different versions, the phone follows the newest (D2). */
export function newestComputerVersion(versions: ReadonlyArray<string>): string | null {
  let newest: string | null = null;
  for (const version of versions) {
    if (androidUpdateTrackOf(version) === null) continue;
    if (newest === null || compareSemverVersions(version, newest) > 0) newest = version;
  }
  return newest;
}

export function androidUpdateTarget(
  appVersion: string,
  computerVersions: ReadonlyArray<string>,
): AndroidUpdateTarget | null {
  const version = newestComputerVersion(computerVersions);
  const track = version === null ? null : androidUpdateTrackOf(version);
  if (version === null || track === null || parseSemver(appVersion) === null) return null;
  if (compareSemverVersions(version, appVersion) <= 0) return null;
  const newerRelease = compareSemverVersions(releaseCore(version), releaseCore(appVersion)) > 0;
  return { need: newerRelease ? "required" : "optional", version, track };
}

export function androidReleaseTag(version: string): string | null {
  const track = androidUpdateTrackOf(version);
  if (track === "stable") return `core-v${version}`;
  if (track === "nightly") return `v${version}`;
  return null;
}

function versionOfReleaseTag(tag: string): string | null {
  const version = /^core-v(\d+\.\d+\.\d+)$/.exec(tag)?.[1] ?? /^v(.+-nightly\..+)$/.exec(tag)?.[1];
  return version !== undefined && androidReleaseTag(version) === tag ? version : null;
}

export function androidApkUrl(tag: string): string {
  return `https://github.com/${UPCOMPUTER_UPDATE_REPOSITORY}/releases/download/${encodeURIComponent(tag)}/${ANDROID_APK_ASSET_NAME}`;
}

/** The versionCode a build uploaded at `uploadedAt` has at most, since it was built before. */
export function apkBuildNumberUpperBound(uploadedAt: string): number | null {
  const time = Date.parse(uploadedAt);
  return Number.isFinite(time) ? Math.floor((time - BUILD_NUMBER_EPOCH_MS) / 60_000) : null;
}

export interface InstalledAndroidApp {
  readonly version: string;
  /** The installed versionCode, when the native module can read it. */
  readonly versionCode: number | null;
}

export interface GitHubReleaseAsset {
  readonly name: string;
  readonly size: number;
  readonly created_at: string;
}

export interface GitHubRelease {
  readonly tag_name: string;
  readonly draft?: boolean | undefined;
  readonly assets: ReadonlyArray<GitHubReleaseAsset>;
}

/**
 * Android refuses a lower versionCode, and versionCode is build time, not release order: a stable
 * built before the installed nightly cannot replace it. The upload time bounds the build time, so a
 * build uploaded no later than the installed one was built is refused before downloading; the
 * native module checks the exact versionCode of the downloaded file.
 */
function isNewerThanInstalled(
  version: string,
  asset: GitHubReleaseAsset,
  installed: InstalledAndroidApp,
): boolean {
  if (compareSemverVersions(version, installed.version) <= 0) return false;
  if (installed.versionCode === null) return true;
  const bound = apkBuildNumberUpperBound(asset.created_at);
  return bound !== null && bound > installed.versionCode;
}

/** The computer's exact release (D2), else the newest release of its track, if newer than the app. */
export function chooseAndroidRelease(
  releases: ReadonlyArray<GitHubRelease>,
  target: AndroidUpdateTarget,
  installed: InstalledAndroidApp,
): AndroidUpdateRelease | null {
  const candidates = releases.flatMap((release) => {
    const version = release.draft ? null : versionOfReleaseTag(release.tag_name);
    const asset = release.assets.find((item) => item.name === ANDROID_APK_ASSET_NAME);
    if (version === null || asset === undefined) return [];
    if (androidUpdateTrackOf(version) !== target.track) return [];
    return [{ version, tag: release.tag_name, asset }];
  });
  const chosen =
    candidates.find((candidate) => candidate.version === target.version) ??
    [...candidates].sort((left, right) => compareSemverVersions(right.version, left.version))[0];
  if (chosen === undefined || !isNewerThanInstalled(chosen.version, chosen.asset, installed)) {
    return null;
  }
  return {
    version: chosen.version,
    tag: chosen.tag,
    url: androidApkUrl(chosen.tag),
    sizeBytes: chosen.asset.size,
  };
}

const RELEASES_API = `https://api.github.com/repos/${UPCOMPUTER_UPDATE_REPOSITORY}/releases`;

/** Looks the target up on GitHub: its own tag first, then the latest releases when that tag is gone. */
export async function findAndroidUpdateRelease(
  target: AndroidUpdateTarget,
  installed: InstalledAndroidApp,
  fetchImpl: typeof fetch = fetch,
): Promise<AndroidUpdateRelease | null> {
  const tag = androidReleaseTag(target.version);
  const headers = { Accept: "application/vnd.github+json" };
  if (tag !== null) {
    const response = await fetchImpl(`${RELEASES_API}/tags/${encodeURIComponent(tag)}`, {
      headers,
    });
    if (response.ok) {
      return chooseAndroidRelease([(await response.json()) as GitHubRelease], target, installed);
    }
    if (response.status !== 404) {
      throw new Error(`GitHub releases answered ${response.status}`);
    }
  }
  const response = await fetchImpl(`${RELEASES_API}?per_page=100`, { headers });
  if (!response.ok) throw new Error(`GitHub releases answered ${response.status}`);
  return chooseAndroidRelease(
    (await response.json()) as ReadonlyArray<GitHubRelease>,
    target,
    installed,
  );
}
