import { describe, expect, it } from "vite-plus/test";

import { providerAuthLabel } from "@t3tools/client-runtime/provider-status";
import type { ServerProvider } from "@t3tools/contracts/server";

import { providerCompatibilityRowHint, providerRowCanUpdateAll } from "./providerStatus";

describe("an old provider version's row", () => {
  // QA .771 saw a 4-month-old Codex 0.145.0 as "Incompatible", with no way forward named.
  const codex0145 = {
    status: "broken" as const,
    latestVersionStatus: "supported" as const,
    message: null,
    recommendedVersion: null,
    recommendedRange: ">=0.159.0",
  };

  it("names the version to reach and how", () => {
    expect(providerCompatibilityRowHint(codex0145, true)).toBe(
      "Update to v0.159.0 or newer with Update all",
    );
    expect(providerCompatibilityRowHint({ ...codex0145, status: "graceful" }, false)).toBe(
      "Limited support. Update to v0.159.0 or newer",
    );
  });

  it("keeps the plain status when updating cannot help", () => {
    expect(
      providerCompatibilityRowHint({ ...codex0145, latestVersionStatus: "broken" }, true),
    ).toBe("Incompatible");
    expect(providerCompatibilityRowHint({ ...codex0145, recommendedRange: "^0.159.0" }, true)).toBe(
      "Incompatible",
    );
  });
});

describe("whether an old provider's row may point at Update all", () => {
  const codex = (canUpdate: boolean) =>
    ({
      instanceId: "codex",
      driver: "codex",
      enabled: true,
      compatibilityAdvisory: { latestVersionStatus: "supported" },
      versionAdvisory: {
        status: "behind_latest",
        latestVersion: "0.159.0",
        canUpdate,
        updateCommand: canUpdate ? "npm i -g @openai/codex@latest" : null,
      },
    }) as unknown as ServerProvider;

  it("only when Update all can update this install", () => {
    expect(providerRowCanUpdateAll(codex(true), [codex(true)])).toBe(true);
    expect(providerRowCanUpdateAll(codex(false), [codex(false)])).toBe(false);
    expect(providerRowCanUpdateAll(undefined, [])).toBe(false);
  });
});

describe("a provider's sign-in method", () => {
  // The app check saw "Authenticated · opencode": the bare type is the driver's internal id.
  it("shows the provider's own label, never its bare type", () => {
    expect(providerAuthLabel({ type: "opencode" })).toBeUndefined();
    expect(providerAuthLabel({ type: "api-key", label: "Grok Build API key" })).toBe(
      "Grok Build API key",
    );
    expect(providerAuthLabel({ type: "customEndpoint" })).toBe("Custom API endpoint");
  });
});
