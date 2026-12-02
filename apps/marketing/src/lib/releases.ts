const REPO = "krl-gr/upcomputer";

export const RELEASE_VERSION = "0.0.41";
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

// Phone app beta links. While a value is empty, the download page hides that
// platform's button, so the section can ship before the link exists.
// iPhone: the public TestFlight link, once Apple's beta review has passed.
export const IOS_TESTFLIGHT_URL = "";
// Android: `${RELEASES_URL}/latest/download/Up.computer-android.apk`, once a
// stable release carries the APK.
export const ANDROID_APK_URL = "";
