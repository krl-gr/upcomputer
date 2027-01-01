import { describe, expect, it } from "vite-plus/test";

import { providerAuthLabel } from "@t3tools/client-runtime/provider-status";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";

import {
  isManagedOpenCodeBinaryPath,
  providerCompatibilityRowHint,
  providerRowCanUpdateAll,
  withoutManagedOpenCodeNote,
} from "./providerStatus";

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
  const label = (auth: Omit<ServerProvider["auth"], "status">) =>
    providerAuthLabel({
      driver: ProviderDriverKind.make("opencode"),
      auth: { status: "authenticated", ...auth },
    });

  it("shows the provider's own label, never its bare type", () => {
    expect(label({ type: "opencode" })).toBeUndefined();
    expect(label({ type: "api-key", label: "Grok Build API key" })).toBe("Grok Build API key");
    expect(label({ type: "customEndpoint" })).toBe("Custom API endpoint");
  });
});

describe("isManagedOpenCodeBinaryPath", () => {
  it("recognizes only the OpenCode the app installed", () => {
    expect(isManagedOpenCodeBinaryPath("/Users/a/.upcomputer/tools/opencode/1.19.3/opencode")).toBe(
      true,
    );
    expect(
      isManagedOpenCodeBinaryPath(
        "C:\\Users\\a\\.upcomputer\\tools\\opencode\\1.19.3\\opencode.exe",
      ),
    ).toBe(true);
    expect(isManagedOpenCodeBinaryPath("/Users/a/.opencode/bin/opencode")).toBe(false);
    expect(isManagedOpenCodeBinaryPath("opencode")).toBe(false);
  });
});

describe("withoutManagedOpenCodeNote", () => {
  const openCode: ServerProvider = {
    instanceId: ProviderInstanceId.make("opencode"),
    driver: ProviderDriverKind.make("opencode"),
    enabled: true,
    installed: true,
    status: "ready",
    auth: { status: "unknown" },
    checkedAt: "2026-08-23T00:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
    version: "1.19.3",
    compatibilityAdvisory: {
      status: "graceful",
      message: "This provider version has limited compatibility with this Up.computer release.",
      recommendedVersion: null,
      recommendedRange: null,
    },
  };
  const managed =
    "/Users/me/Library/Application Support/Up.computer/tools/opencode/1.19.3/opencode";

  it("drops the 1.x note for the OpenCode the app pinned and installed", () => {
    expect(withoutManagedOpenCodeNote(openCode, managed)?.compatibilityAdvisory).toBeUndefined();
    expect(
      withoutManagedOpenCodeNote(openCode, "C:\\Up\\tools\\opencode\\1.19.3\\opencode.exe")
        ?.compatibilityAdvisory,
    ).toBeUndefined();
  });

  it("keeps it for the user's own OpenCode and for any other advisory", () => {
    expect(withoutManagedOpenCodeNote(openCode, "")).toBe(openCode);
    expect(withoutManagedOpenCodeNote(openCode, "/Users/me/.opencode/bin/opencode")).toBe(openCode);
    const other = { ...openCode, version: "1.19.4" };
    expect(withoutManagedOpenCodeNote(other, managed)).toBe(other);
    const broken = {
      ...openCode,
      compatibilityAdvisory: { ...openCode.compatibilityAdvisory!, status: "broken" as const },
    };
    expect(withoutManagedOpenCodeNote(broken, managed)).toBe(broken);
  });
});
