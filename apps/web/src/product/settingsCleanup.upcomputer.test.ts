import { describe, expect, it } from "vite-plus/test";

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
});
