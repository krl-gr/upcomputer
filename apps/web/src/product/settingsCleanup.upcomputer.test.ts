import type { ProjectScript } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { listedProjectActions } from "../projectSetupActions/setupActionsOnly";
import {
  displayedEnvironmentIdentificationMode,
  withoutHiddenVersionPill,
} from "../sidebarHeader/environmentIdentification";
import { showsAutoSettleSettings } from "./autoSettleSettings";

const settlingServer = {
  serverConfig: { environment: { capabilities: { threadAutoSettlement: true } } },
};
const quietServer = { serverConfig: { environment: { capabilities: {} } } };

describe("settings rows our product cannot act on", () => {
  it("shows Auto-settle only where a connected server settles threads", () => {
    expect(showsAutoSettleSettings([quietServer], false)).toBe(false);
    expect(showsAutoSettleSettings([], false)).toBe(false);
    expect(showsAutoSettleSettings([quietServer, settlingServer], false)).toBe(true);
    expect(showsAutoSettleSettings([quietServer], true)).toBe(true);
  });

  it("drops the Version pill our sidebar header cannot show, and shows a stored pill as None", () => {
    const options = [
      ["artwork", "Dev artwork"],
      ["pill", "Version pill"],
      ["none", "None"],
    ] as const;
    expect(withoutHiddenVersionPill(options, false).map(([mode]) => mode)).toEqual([
      "artwork",
      "none",
    ]);
    expect(withoutHiddenVersionPill(options, true)).toEqual(options);
    expect(displayedEnvironmentIdentificationMode("pill", false)).toBe("none");
    expect(displayedEnvironmentIdentificationMode("pill", true)).toBe("pill");
    expect(displayedEnvironmentIdentificationMode("dev-artwork", false)).toBe("dev-artwork");
  });

  it("lists only worktree setup actions without the terminal", () => {
    const script = (id: string, runOnWorktreeCreate: boolean): ProjectScript => ({
      id,
      name: id,
      command: id,
      icon: "play",
      runOnWorktreeCreate,
    });
    const setup = script("install", true);
    const manual = script("dev", false);
    expect(listedProjectActions([manual, setup], true)).toEqual([setup]);
    expect(listedProjectActions([manual, setup], false)).toEqual([manual, setup]);
  });
});
