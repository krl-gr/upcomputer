import { isProviderAvailable, type ServerProvider } from "@t3tools/contracts/server";
import { mSource, msg, type M } from "gt-i18n";

import { providerStatusText } from "./providerStatusText.ts";
import { isProviderCheckPending } from "./state/providerInstanceDisplay.ts";

/** Up.computer adds "checking" (no check has reported yet) and "notInstalled" (a normal state). */
export type ProviderStatusKey =
  | "checking"
  | "disabled"
  | "error"
  | "neutral"
  | "notInstalled"
  | "ready"
  | "warning";

/** The server names a custom endpoint in English; other auth labels are product or plan names. */
export function providerAuthLabel(
  auth: Pick<ServerProvider["auth"], "label" | "type">,
  resolve: M = mSource,
): string | undefined {
  if (auth.type === "customEndpoint") return resolve(msg("Custom API endpoint"));
  // Up.computer: a bare type is an internal id ("opencode", "apiKey"), not words for people.
  return auth.label;
}

// Antigravity's local health check verifies installation, not Google sign-in.
// API-key and Agent Platform warnings still need attention.
function isAntigravitySignInUnchecked(provider: ServerProvider): boolean {
  return (
    provider.driver === "antigravity" &&
    provider.installed &&
    provider.status === "warning" &&
    provider.auth.status === "unknown" &&
    (provider.auth.type === undefined ||
      provider.auth.type === "oauth-personal" ||
      provider.auth.type === "oauth-business")
  );
}

/** Until a check reports, a provider is neither missing nor in need of attention. */
export function getProviderStatusKey(
  provider: ServerProvider | undefined,
  enabled: boolean = provider?.enabled ?? true,
): ProviderStatusKey {
  if (!enabled || provider?.enabled === false) return "disabled";
  // Up.computer: `statusPending` marks the placeholder published before the first check.
  if (provider === undefined || provider.statusPending === true) return "checking";
  if (isAntigravitySignInUnchecked(provider)) return "neutral";
  if (!provider.installed) return "notInstalled";
  return provider.status;
}

export function getProviderSummary(provider: ServerProvider | undefined, resolve: M = mSource) {
  if (!provider) {
    return {
      headline: resolve(msg("Checking provider status")),
      detail: resolve(
        msg("Waiting for the server to report installation and authentication details."),
      ),
    };
  }
  const message = provider.message === undefined ? undefined : providerStatusText(provider.message);
  if (!provider.enabled || provider.status === "disabled") {
    return {
      headline: resolve(msg({ context: "provider status" })`Disabled`),
      detail:
        message ??
        resolve(msg("This provider is installed but disabled for new sessions in Up.computer.")),
    };
  }
  // Up.computer: the placeholder before the first check says nothing about the provider yet.
  if (provider.statusPending === true) {
    return { headline: resolve(msg("Checking…")), detail: null };
  }
  // An ACP agent that is not prepared reports the same fields as one still being checked.
  if (
    isProviderAvailable(provider) &&
    provider.driver !== "acpRegistry" &&
    isProviderCheckPending(provider)
  ) {
    return {
      headline: resolve(msg("Checking provider status")),
      detail: message ?? null,
    };
  }
  if (!provider.installed) {
    return {
      headline: resolve(msg({ context: "provider status, CLI is missing" })`Not installed`),
      detail: message ?? resolve(msg("CLI not detected on PATH.")),
    };
  }
  if (provider.auth.status === "unauthenticated") {
    const authLabel = providerAuthLabel(provider.auth, resolve);
    return {
      headline: authLabel
        ? resolve(msg`Not authenticated · ${{ method: authLabel }}`)
        : resolve(msg("Not authenticated")),
      detail: message ?? null,
    };
  }
  if (isAntigravitySignInUnchecked(provider)) {
    return {
      headline: resolve(msg("Installed · Sign-in not checked")),
      detail: message ?? null,
    };
  }
  if (provider.status === "warning") {
    return {
      headline: resolve(msg("Needs attention")),
      detail:
        message ??
        resolve(msg("The provider is installed, but the server could not fully verify it.")),
    };
  }
  if (provider.status === "error") {
    return {
      headline: resolve(msg({ context: "provider status" })`Unavailable`),
      detail: message ?? resolve(msg("The provider failed its startup checks.")),
    };
  }
  if (provider.auth.status === "authenticated") {
    const authLabel = providerAuthLabel(provider.auth, resolve);
    return {
      headline: authLabel
        ? resolve(msg`Authenticated · ${{ method: authLabel }}`)
        : resolve(msg("Authenticated")),
      detail: message ?? null,
    };
  }
  return {
    headline: resolve(msg({ context: "provider status" })`Available`),
    detail: message ?? null,
  };
}

/** An instance's status under its effective switch, which a project override can move off the snapshot's. */
export function getProviderInstanceSummary(
  provider: ServerProvider | undefined,
  enabled: boolean,
  resolve: M = mSource,
) {
  return enabled
    ? getProviderSummary(provider && { ...provider, enabled }, resolve)
    : { headline: resolve(msg({ context: "provider status" })`Disabled`), detail: null };
}

export function getProviderVersionLabel(version: string | null | undefined) {
  if (!version) return null;
  const antigravity = /^agy_acp_server_(\d{4})(\d{2})(\d{2})_\d+(?:_(\w+))?$/.exec(version);
  if (antigravity) {
    const [, year, month, day, candidate] = antigravity;
    return `${year}-${month}-${day}${candidate ? ` ${candidate}` : ""}`;
  }
  return /^\d/.test(version) ? `v${version}` : version;
}
