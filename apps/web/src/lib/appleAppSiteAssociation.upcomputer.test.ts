// oxlint-disable-next-line effecttsgo/node-builtin-import -- Test reads the raw public AASA file outside an Effect runtime.
import * as NodeFS from "node:fs";
import { describe, expect, it } from "vite-plus/test";

import { buildAppleAppSiteAssociation } from "../../vite/appleAppSiteAssociation";

const PUBLIC_AASA_JSON = NodeFS.readFileSync(
  new URL("../../public/.well-known/apple-app-site-association.json", import.meta.url),
  "utf8",
);

describe("buildAppleAppSiteAssociation", () => {
  it("keeps the upstream association unchanged when T3CODE_IOS_TEAM_ID is unset", () => {
    expect(buildAppleAppSiteAssociation(PUBLIC_AASA_JSON, undefined)).toBe(PUBLIC_AASA_JSON);
    expect(buildAppleAppSiteAssociation(PUBLIC_AASA_JSON, "   ")).toBe(PUBLIC_AASA_JSON);
  });

  it("adds Up.computer mobile app IDs for /threads/* while preserving T3 entries", () => {
    const generated = buildAppleAppSiteAssociation(PUBLIC_AASA_JSON, "ABCDE12345");
    const parsed = JSON.parse(generated) as {
      applinks: { details: Array<{ appIDs: string[]; components: Array<Record<string, string>> }> };
    };
    const detail = parsed.applinks.details[0];

    expect(detail?.components).toEqual([{ "/": "/threads/*" }]);
    expect(detail?.appIDs).toEqual([
      "ARK85ZXQ4Z.com.t3tools.t3code",
      "ARK85ZXQ4Z.com.t3tools.t3code.preview",
      "ARK85ZXQ4Z.com.t3tools.t3code.dev",
      "ABCDE12345.computer.up.upcomputer.mobile",
      "ABCDE12345.computer.up.upcomputer.mobile.preview",
      "ABCDE12345.computer.up.upcomputer.mobile.dev",
    ]);
    // Applying the same team ID twice must not duplicate entries.
    expect(buildAppleAppSiteAssociation(generated, "ABCDE12345")).toBe(generated);
  });

  it("rejects malformed Apple Team IDs", () => {
    expect(() => buildAppleAppSiteAssociation(PUBLIC_AASA_JSON, "not-a-team")).toThrow(
      /10-character Apple Team ID/,
    );
  });
});
