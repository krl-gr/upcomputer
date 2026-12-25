import type { DesktopUpdateChannel } from "@t3tools/contracts/ipc";
import { upcomputerTrackDownloadUrl } from "@t3tools/shared/upcomputerIdentity";
import { getMessages, msg } from "gt-react";

import { toastManager } from "../components/ui/toast";

/** Opens where a build of `channel` is downloaded, since this app cannot switch to it itself. */
export async function openUpdateTrackDownload(channel: DesktopUpdateChannel): Promise<void> {
  const url = upcomputerTrackDownloadUrl(channel);
  try {
    if (await window.desktopBridge?.openExternal(url)) return;
  } catch {}
  const m = await getMessages();
  toastManager.add({
    type: "error",
    title: m(msg("Unable to open the download page")),
    description: url,
  });
}
