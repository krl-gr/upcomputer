import {
  ANDROID_APK_URL,
  IOS_TESTFLIGHT_URL,
  RELEASE_TAG,
  RELEASE_URL,
  RELEASE_VERSION,
  releaseAssetUrl,
} from "./releases";

export interface DownloadItem {
  name: string;
  note?: string;
  href: string;
  platform: string;
  architecture?: string;
  format: string;
  external?: boolean;
}

export const DESKTOP_DOWNLOADS: DownloadItem[] = [
  {
    name: "macOS",
    note: "Apple silicon",
    href: releaseAssetUrl("arm64.dmg"),
    platform: "macos",
    architecture: "arm64",
    format: "dmg",
  },
  {
    name: "macOS",
    note: "Intel",
    href: releaseAssetUrl("x64.dmg"),
    platform: "macos",
    architecture: "x64",
    format: "dmg",
  },
  {
    name: "Windows",
    href: releaseAssetUrl("x64.exe"),
    platform: "windows",
    architecture: "x64",
    format: "exe",
  },
  {
    name: "Linux",
    note: "x64",
    href: releaseAssetUrl("x86_64.AppImage"),
    platform: "linux",
    architecture: "x86_64",
    format: "appimage",
  },
  ...(hasLinuxArm64(RELEASE_VERSION)
    ? [
        {
          name: "Linux",
          note: "ARM64",
          href: releaseAssetUrl("arm64.AppImage"),
          platform: "linux",
          architecture: "arm64",
          format: "appimage",
        },
      ]
    : []),
];

// Releases before 0.0.44 carry no Linux arm64 AppImage, and the site links the
// pinned release until its finalize job moves RELEASE_VERSION.
function hasLinuxArm64(version: string): boolean {
  const [major = 0, minor = 0, patch = 0] = version.split(".").map(Number);
  return major > 0 || minor > 0 || patch >= 44;
}

export const PHONE_DOWNLOADS: DownloadItem[] = [
  {
    name: "iPhone",
    note: "beta, TestFlight",
    href: IOS_TESTFLIGHT_URL,
    platform: "ios",
    format: "testflight",
    external: true,
  },
  {
    name: "Android",
    note: "beta, APK",
    href: ANDROID_APK_URL,
    platform: "android",
    format: "apk",
  },
];

export const ANDROID_HINT = "Android will ask you to allow installs from your browser.";

/** Stroke paths (24px grid) for the mark at the end of a download link. */
export const DOWNLOAD_ARROW = '<path d="M12 4v12"/><path d="m6 11 6 6 6-6"/><path d="M5 20h14"/>';
export const EXTERNAL_ARROW = '<path d="M8 7h9v9"/><path d="M17 7 7 17"/>';

/** The link attributes of a download: where it goes and what analytics records. */
export function downloadLinkAttrs(item: DownloadItem, placement: string) {
  return {
    href: item.href,
    target: item.external ? "_blank" : undefined,
    rel: item.external ? "noopener noreferrer" : undefined,
    "data-analytics-event": "marketing_download_clicked",
    "data-analytics-platform": item.platform,
    "data-analytics-architecture": item.architecture,
    "data-analytics-format": item.format,
    "data-analytics-release": RELEASE_TAG,
    "data-analytics-placement": placement,
  };
}

/** The link attributes of the changelog link. */
export function changelogLinkAttrs(placement: string) {
  return {
    href: RELEASE_URL,
    target: "_blank",
    rel: "noopener noreferrer",
    "data-analytics-event": "marketing_changelog_clicked",
    "data-analytics-placement": placement,
  };
}
