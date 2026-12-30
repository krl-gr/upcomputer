import { describe, expect, it } from "vite-plus/test";

import { isDesignAppUrl, isMainframeDesignUrl, isPaperDesignUrl } from "./designAppUrls.ts";

describe("designAppUrls", () => {
  it("allows exact Paper and Mainframe deep links", () => {
    const allowedPaperUrls = [
      "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pa2G/a4HO5",
      "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pc2D/b4CC5",
      "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pb2B",
      "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/p-22-0/2Z8H-0",
      "paper://file/01KAB0C1D2E3F4G5H6J7K8M9NP/p-1C0?node=A-1",
      "paper://file/01KAB0C1D2E3F4G5H6J7K8M9NP",
      "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pa2G/c-123",
    ];
    for (const rawUrl of allowedPaperUrls) {
      const url = new URL(rawUrl);
      expect(isPaperDesignUrl(url, rawUrl)).toBe(true);
      expect(isDesignAppUrl(url, rawUrl)).toBe(true);
    }

    const allowedMainframeUrls = [
      "mainframe://file/stbn2n7db3",
      "mainframe://file/i9wweb7xmn?node-id=frame%3A2",
    ];
    for (const rawUrl of allowedMainframeUrls) {
      const url = new URL(rawUrl);
      expect(isMainframeDesignUrl(url, rawUrl)).toBe(true);
      expect(isDesignAppUrl(url, rawUrl)).toBe(true);
    }
  });

  it.each([
    "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pa2G/a4HO5/extra",
    "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pa2G%2Fa4HO5",
    "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/bad_page",
    "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pa2G/bad$node",
    "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pa2G/",
    "paper://file/01KAB0C1D2E3F4G5H6J7K8M9NP/../settings",
    "paper://user@file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pa2G/a4HO5",
    "paper://file:8080/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pa2G/a4HO5",
    "paper://file/01M7TKK9B2Y2PSQSPQTQ58NDHZ/Pa2G/a4HO5#top",
    "paper://file/01KAB0C1D2E3F4G5H6J7K8M9NP/p-1C0?node=A-1&run=x",
    "paper://file/01KAB0C1D2E3F4G5H6J7K8M9NP/p-1C0?node=",
    "paper://other/01KAB0C1D2E3F4G5H6J7K8M9NP",
    "mainframe://file/stbn2n7db",
    "mainframe://file/stbn2n7db3/",
    "mainframe://file/stbn2n7db3/extra",
    "mainframe://file/stbn2n7db0",
    "mainframe://file/Stbn2n7db3",
    "mainframe://file/stbn2n7db3?node-id=",
    "mainframe://file/stbn2n7db3?node-id=frame:2",
    "mainframe://file/stbn2n7db3?node-id=..%2Fsecret",
    "mainframe://file/stbn2n7db3?node-id=bad+space",
    "mainframe://file/stbn2n7db3?node-id=a&preview=1",
    "mainframe://file/stbn2n7db3?other=1",
    "mainframe://file/stbn2n7db3#hash",
    "mainframe://user@file/stbn2n7db3",
    "mainframe://other/stbn2n7db3",
    "magicpath://auth?token=secret",
  ])("rejects invalid or unsafe deep link %s", (rawUrl) => {
    expect(isDesignAppUrl(new URL(rawUrl), rawUrl)).toBe(false);
  });
});
