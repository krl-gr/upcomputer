import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it } from "vite-plus/test";

import {
  getProviderVersionAdvisoryPresentation,
  isManagedOpenCodeBinaryPath,
  withoutManagedOpenCodeNote,
} from "./providerStatus";

const provider: ServerProvider = {
  instanceId: ProviderInstanceId.make("codex"),
  driver: ProviderDriverKind.make("codex"),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated", label: "ChatGPT" },
  checkedAt: "2026-08-23T00:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
};

it("does not suggest copying a command that installs an incompatible latest version", () => {
  const advisory = {
    status: "behind_latest" as const,
    currentVersion: "1.0.0",
    latestVersion: "2.0.0",
    updateCommand: "npm install -g fixture@latest",
    canUpdate: true,
    checkedAt: provider.checkedAt,
    message: null,
  };
  const compatibility = {
    status: "supported" as const,
    latestVersionStatus: "broken" as const,
    message: null,
    recommendedRange: null,
    recommendedVersion: null,
  };
  expect(getProviderVersionAdvisoryPresentation(advisory, compatibility)).toBeNull();
  expect(
    getProviderVersionAdvisoryPresentation(advisory, { ...compatibility, status: "broken" }, false),
  ).toBeNull();
  expect(
    getProviderVersionAdvisoryPresentation(advisory, {
      ...compatibility,
      latestVersionStatus: "supported",
    }),
  ).not.toBeNull();
});

it("shows compatibility in the version popover even when the installed version is current", () => {
  const advisory = {
    status: "current" as const,
    currentVersion: "2.0.0",
    latestVersion: "2.0.0",
    updateCommand: "npm install -g fixture@latest",
    canUpdate: true,
    checkedAt: provider.checkedAt,
    message: null,
  };
  const compatibility = {
    status: "broken" as const,
    latestVersionStatus: "broken" as const,
    message: "This version drops turns. Use 1.9.0.",
    recommendedRange: null,
    recommendedVersion: "1.9.0",
  };
  expect(getProviderVersionAdvisoryPresentation(advisory, compatibility)).toEqual({
    title: "Known broken version",
    detail: compatibility.message,
    updateCommand: null,
    emphasis: "strong",
    targetVersion: "1.9.0",
  });
  expect(
    getProviderVersionAdvisoryPresentation(undefined, {
      ...compatibility,
      status: "graceful",
      recommendedVersion: null,
      recommendedRange: ">=2.1.0",
      message: null,
    }),
  ).toEqual({
    title: "Limited support",
    detail: "Use >=2.1.0 for full support.",
    updateCommand: null,
    emphasis: "normal",
    targetVersion: null,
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
    ...provider,
    instanceId: ProviderInstanceId.make("opencode"),
    driver: ProviderDriverKind.make("opencode"),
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
