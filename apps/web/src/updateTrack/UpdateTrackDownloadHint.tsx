import type { DesktopUpdateChannel } from "@t3tools/contracts/ipc";
import { desktopTrackMismatchText } from "@t3tools/client-runtime/state/server";
import { desktopUpdateChannelOf } from "@t3tools/shared/cliRelease";
import { T, useMessages } from "gt-react";

import { APP_VERSION } from "../branding";
import { Button } from "../components/ui/button";
import { openUpdateTrackDownload } from "./openUpdateTrackDownload";

/**
 * Update track row text while this app runs a build of another track. Up.computer has no in-app
 * track switch, so it says how to install the saved track and links to its downloads.
 */
export function UpdateTrackDownloadHint({ savedChannel }: { savedChannel: DesktopUpdateChannel }) {
  const messages = useMessages();
  return (
    <>
      {messages(
        desktopTrackMismatchText({
          buildChannel: desktopUpdateChannelOf(APP_VERSION),
          savedChannel,
        }),
      )}{" "}
      <Button size="xs" variant="link" onClick={() => void openUpdateTrackDownload(savedChannel)}>
        <UpdateTrackDownloadLabel channel={savedChannel} />
      </Button>
    </>
  );
}

/** The saved track's download button, named alike in Settings, the bell and the app menu. */
export function UpdateTrackDownloadLabel({ channel }: { channel: DesktopUpdateChannel }) {
  // A Nightly build may be newer than every Stable, so this one names a page, not an install.
  return channel === "nightly" ? <T>Download Nightly</T> : <T>Stable downloads</T>;
}
