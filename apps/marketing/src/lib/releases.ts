const REPO = "krl-gr/upcomputer";

export const RELEASE_VERSION = "0.0.42";
export const RELEASE_TAG = `core-v${RELEASE_VERSION}`;
export const RELEASES_URL = `https://github.com/${REPO}/releases`;
export const RELEASE_URL = `${RELEASES_URL}/tag/${RELEASE_TAG}`;

export function releaseAssetUrl(suffix: string): string {
  // AppImages carry no version in the file name, so electron-updater can replace
  // the installed file in place (upstream pingdotgg/t3code#36306).
  const assetName = suffix.endsWith(".AppImage")
    ? `Up.computer-${suffix}`
    : `Up.computer-${RELEASE_VERSION}-${suffix}`;
  return `${RELEASES_URL}/download/${RELEASE_TAG}/${assetName}`;
}

// Phone app betas, linked from the download page.
export const IOS_TESTFLIGHT_URL = "https://testflight.apple.com/join/By1SEnwf";
// Every stable release from 0.0.42 on carries the APK under this name, which
// has no version in it, so the link always gives the newest one.
export const ANDROID_APK_URL = `${RELEASES_URL}/latest/download/Up.computer-android.apk`;
