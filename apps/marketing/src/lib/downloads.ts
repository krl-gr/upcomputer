import {
  ANDROID_APK_URL,
  IOS_TESTFLIGHT_URL,
  RELEASE_TAG,
  RELEASE_URL,
  releaseAssetUrl,
} from "./releases";

export interface DownloadItem {
  /** File name in public/platforms, without the extension. */
  icon: "apple" | "windows" | "linux" | "android";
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
    icon: "apple",
    name: "macOS",
    note: "Apple silicon",
    href: releaseAssetUrl("arm64.dmg"),
    platform: "macos",
    architecture: "arm64",
    format: "dmg",
  },
  {
    icon: "apple",
    name: "macOS",
    note: "Intel",
    href: releaseAssetUrl("x64.dmg"),
    platform: "macos",
    architecture: "x64",
    format: "dmg",
  },
  {
    icon: "windows",
    name: "Windows",
    href: releaseAssetUrl("x64.exe"),
    platform: "windows",
    architecture: "x64",
    format: "exe",
  },
  {
    icon: "linux",
    name: "Linux",
    href: releaseAssetUrl("x86_64.AppImage"),
    platform: "linux",
    architecture: "x86_64",
    format: "appimage",
  },
];

export const PHONE_DOWNLOADS: DownloadItem[] = [
  {
    icon: "apple",
    name: "iPhone",
    note: "beta, TestFlight",
    href: IOS_TESTFLIGHT_URL,
    platform: "ios",
    format: "testflight",
    external: true,
  },
  {
    icon: "android",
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
