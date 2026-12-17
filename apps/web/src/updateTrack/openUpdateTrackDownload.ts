import type { DesktopUpdateChannel } from "@t3tools/contracts";
import { upcomputerTrackDownloadUrl } from "@t3tools/shared/upcomputerIdentity";
import { msg } from "gt-react";

import { toastManager } from "../components/ui/toast";
import { m } from "../i18n/messages";

/** Opens where a build of `channel` is downloaded, since this app cannot switch to it itself. */
export async function openUpdateTrackDownload(channel: DesktopUpdateChannel): Promise<void> {
  const url = upcomputerTrackDownloadUrl(channel);
  try {
    if (await window.desktopBridge?.openExternal(url)) return;
  } catch {}
  toastManager.add({
    type: "error",
    title: m(msg("Unable to open the download page")),
    description: url,
  });
}
