import { expect, it } from "vite-plus/test";
import { resolveLinuxDesktopEntryName } from "../src/app/DesktopEarlyElectronStartup.ts";
import { CLIENT_NAMES } from "./captureService.js";

it("accepts the D-Bus name each Up.computer build requests for capture", () => {
  for (const isDevelopment of [false, true]) {
    const appId = resolveLinuxDesktopEntryName(isDevelopment).replace(/\.desktop$/, "");
    expect(CLIENT_NAMES).toContain(`${appId}.SnapShot`);
  }
});
