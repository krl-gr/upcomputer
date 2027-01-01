import type * as Electron from "electron";
import {
  holdBackgroundThrottlingOff,
  isBackgroundThrottlingHeldOff,
} from "../window/backgroundThrottling.ts";

type DrivenContents = Pick<
  Electron.WebContents,
  "isDestroyed" | "getBackgroundThrottling" | "setBackgroundThrottling" | "mainFrame" | "send"
>;

type DrivenGuest = DrivenContents &
  Pick<Electron.WebContents, "id" | "hostWebContents" | "once" | "off">;

const hold = (
  contents: DrivenContents,
  owner: "driven-guest" | `driven-guest:${number}`,
  held: boolean,
) => {
  if (contents.isDestroyed()) return;
  // Contents created without throttling must not get it when the agent lets go.
  if (held && !isBackgroundThrottlingHeldOff(contents) && !contents.getBackgroundThrottling())
    return;
  holdBackgroundThrottlingOff(contents, owner, held);
};

const DRIVEN_OWNER = "driven-guest";
const drivenGuests = new Map<number, () => void>();

/**
 * Windows stops drawing a minimized, covered or display-off window, so the guest an agent
 * drives gets no frames: screenshots and native clicks stall. The guest and the app window
 * that paints it stay unthrottled while the agent drives it. macOS keeps drawing them.
 */
export function keepDrivenGuestPainting(
  guest: DrivenGuest,
  driven: boolean,
  platform: NodeJS.Platform,
): void {
  if (platform !== "win32") return;
  const release = drivenGuests.get(guest.id);
  if (driven === (release !== undefined)) return;
  try {
    if (release) {
      guest.off("destroyed", release);
      release();
      hold(guest, DRIVEN_OWNER, false);
      return;
    }
    const host = guest.hostWebContents;
    const hostOwner = `${DRIVEN_OWNER}:${guest.id}` as const;
    const releaseHost = () => {
      drivenGuests.delete(guest.id);
      if (host) hold(host, hostOwner, false);
    };
    drivenGuests.set(guest.id, releaseHost);
    guest.once("destroyed", releaseHost);
    hold(guest, DRIVEN_OWNER, true);
    if (host) hold(host, hostOwner, true);
  } catch {
    // A guest or window torn down mid-change has nothing left to paint.
  }
}
