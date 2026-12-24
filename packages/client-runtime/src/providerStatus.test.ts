import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it } from "vite-plus/test";

import { getProviderStatusKey, getProviderSummary } from "./providerStatus.ts";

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

describe("getProviderSummary", () => {
  it("shows a provider whose first check is still running as checking, without a warning", () => {
    // The placeholder a driver publishes at startup: not installed, warning,
    // unknown auth. Before this it read "Not found" or "Needs attention".
    const pending: ServerProvider = {
      ...provider,
      installed: false,
      version: null,
      status: "warning",
      auth: { status: "unknown" },
      message: "OpenCode provider status has not been checked in this session yet.",
      statusPending: true,
    };
    expect(getProviderSummary(pending)).toEqual({ headline: "Checking…", detail: null });
    expect(getProviderStatusKey(pending, true)).toBe("checking");
    expect(getProviderStatusKey(undefined, true)).toBe("checking");
    expect(getProviderStatusKey(pending, false)).toBe("disabled");
    expect(getProviderStatusKey({ ...pending, statusPending: false }, true)).toBe("notInstalled");
  });

  it("does not hide a provider error behind a previous authenticated state", () => {
    expect(
      getProviderSummary({
        ...provider,
        status: "error",
        message: "The provider process failed to start.",
      }),
    ).toEqual({
      headline: "Unavailable",
      detail: "The provider process failed to start.",
    });
  });

  it("keeps authentication failures actionable when their provider status is error", () => {
    expect(
      getProviderSummary({
        ...provider,
        status: "error",
        auth: { status: "unauthenticated" },
        message: "Run codex login.",
      }),
    ).toEqual({
      headline: "Not authenticated",
      detail: "Run codex login.",
    });
  });
});
