import * as Effect from "effect/Effect";

import type { DesktopUpdateChannel } from "@t3tools/contracts/ipc";
import { upcomputerTrackDownloadUrl } from "@t3tools/shared/upcomputerIdentity";
import { msg } from "gt-i18n";

import * as ElectronDialog from "../electron/ElectronDialog.ts";
import * as ElectronShell from "../electron/ElectronShell.ts";
import { m } from "../i18n/messages.ts";

/**
 * App menu answer for a build off its saved update track. Up.computer has no in-app track switch,
 * so it offers the saved track's download page. The text repeats client-runtime's
 * `upcomputerTrackDownloadText` because the desktop catalog only extracts desktop sources.
 */
export const showUpcomputerTrackDownloadDialog = Effect.fn(
  "desktop.updates.showUpcomputerTrackDownloadDialog",
)(function* (savedChannel: DesktopUpdateChannel, buildChannel: DesktopUpdateChannel) {
  const electronDialog = yield* ElectronDialog.ElectronDialog;
  const { response } = yield* electronDialog.showMessageBox({
    type: "info",
    title: m(msg("Update track")),
    message:
      savedChannel === "nightly"
        ? m(msg("Nightly needs a manual install."))
        : m(msg("Stable needs a manual install.")),
    detail:
      buildChannel === "nightly"
        ? m(
            msg(
              "This Nightly build can't switch itself to Stable. To get Stable, wait for a Stable release newer than this build, download it from up.computer/download and install it in place of this app. Or switch the update track back to Nightly.",
            ),
          )
        : m(
            msg(
              "This Stable build can't switch itself to Nightly. To get Nightly, download the latest Nightly build from GitHub Releases and install it in place of this app. Or switch the update track back to Stable.",
            ),
          ),
    // The same button name as Settings and the bell.
    buttons: [
      savedChannel === "nightly" ? m(msg("Download Nightly")) : m(msg("Stable downloads")),
      m(msg("OK")),
    ],
    defaultId: 0,
    cancelId: 1,
  });
  if (response !== 0) return;
  const electronShell = yield* ElectronShell.ElectronShell;
  yield* electronShell.openExternal(upcomputerTrackDownloadUrl(savedChannel));
});
