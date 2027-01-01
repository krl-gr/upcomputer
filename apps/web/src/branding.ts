import type { DesktopAppBranding } from "@t3tools/contracts/ipc";
import { releaseChannelOf } from "@t3tools/shared/releaseResource";
import { formatAppDisplayName, resolveHostedAppChannelLabel } from "./branding.logic";
import { UPCOMPUTER_PRODUCT_NAME, UPCOMPUTER_SITE_URL } from "@t3tools/shared/upcomputerIdentity";

function readInjectedDesktopAppBranding(): DesktopAppBranding | null {
  if (typeof window === "undefined") {
    return null;
  }

  return window.desktopBridge?.getAppBranding() ?? null;
}

const injectedDesktopAppBranding = readInjectedDesktopAppBranding();
const hostedAppChannel = import.meta.env.VITE_HOSTED_APP_CHANNEL?.trim().toLowerCase();

export const HOSTED_APP_CHANNEL =
  hostedAppChannel === "latest" || hostedAppChannel === "nightly" ? hostedAppChannel : null;
export const HOSTED_APP_CHANNEL_LABEL = resolveHostedAppChannelLabel(HOSTED_APP_CHANNEL);
export const APP_BASE_NAME = injectedDesktopAppBranding?.baseName ?? UPCOMPUTER_PRODUCT_NAME;
// Up.computer ships as Alpha; upstream's resolveWebAppStageLabel says "Beta".
export const APP_STAGE_LABEL =
  injectedDesktopAppBranding?.stageLabel ??
  HOSTED_APP_CHANNEL_LABEL ??
  (import.meta.env.DEV ? "Dev" : "Alpha");
export const APP_DISPLAY_NAME =
  injectedDesktopAppBranding?.displayName ??
  formatAppDisplayName({ baseName: APP_BASE_NAME, stageLabel: APP_STAGE_LABEL });
export const APP_VERSION = import.meta.env.APP_VERSION || "0.0.0";
// PR previews can't mark themselves in APP_VERSION without breaking the version-skew check against the server.
export const RELEASE_CHANNEL =
  import.meta.env.DEV || import.meta.env.VITE_RELEASE_CHANNEL === "dev"
    ? "dev"
    : import.meta.env.VITE_RELEASE_CHANNEL === "preview"
      ? "preview"
      : releaseChannelOf(APP_VERSION);
export const DESKTOP_DOWNLOAD_URL = `${UPCOMPUTER_SITE_URL}/download/`;
// Our download page lists the iPhone (TestFlight) and Android apps.
export const MOBILE_APP_URL = `${UPCOMPUTER_SITE_URL}/download/`;
