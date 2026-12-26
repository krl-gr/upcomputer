import type { DesktopUpdateChannel } from "@t3tools/contracts/ipc";
import { msg } from "gt-i18n";

/**
 * Marked text for a desktop app whose build track differs from its saved update track. Up.computer
 * has no in-app track switch, so it says where to download a build of the saved track. It never
 * suggests an older Stable over a Nightly, which may not know the Nightly's database.
 */
export function upcomputerTrackDownloadText(buildChannel: DesktopUpdateChannel): string {
  return buildChannel === "nightly"
    ? msg(
        "This Nightly build can't switch itself to Stable. To get Stable, wait for a Stable release newer than this build, download it from up.computer/download and install it in place of this app. Or switch the update track back to Nightly.",
      )
    : msg(
        "This Stable build can't switch itself to Nightly. To get Nightly, download the latest Nightly build from GitHub Releases and install it in place of this app. Or switch the update track back to Stable.",
      );
}
