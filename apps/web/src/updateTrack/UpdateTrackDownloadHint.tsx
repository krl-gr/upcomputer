import type { DesktopUpdateChannel } from "@t3tools/contracts";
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
        {/* A Nightly build may be newer than every Stable, so this one names a page, not an install. */}
        {savedChannel === "nightly" ? <T>Download Nightly</T> : <T>Stable downloads</T>}
      </Button>
    </>
  );
}
