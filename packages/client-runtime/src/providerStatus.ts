import { isProviderAvailable, type ServerProvider } from "@t3tools/contracts/server";
import { mSource, msg, type M } from "gt-i18n";

import { providerClients } from "./providerClients.ts";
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
  { auth, driver }: Pick<ServerProvider, "auth" | "driver">,
  resolve: M = mSource,
): string | undefined {
  if (auth.type === "customEndpoint") return resolve(msg("Custom API endpoint"));
  // "Grok Build account" says no more than that it is signed in.
  if (auth.label === `${providerClients.get(driver)?.label} account`) return undefined;
  // "ChatGPT Pro 200 Subscription" names a plan without its last word; "Claude Subscription" doesn't.
  // Up.computer: a bare type is an internal id ("opencode", "apiKey"), not words for people.
  return auth.label?.replace(/^(\S+ \S.*) Subscription$/, "$1");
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
  if (!isProviderAvailable(provider)) return "error";
  if (isAntigravitySignInUnchecked(provider)) return "neutral";
  if (!provider.installed) return "notInstalled";
  return provider.status;
}

/** The color of an instance's status dot under its effective switch. */
export function providerStatusTone(
  provider: ServerProvider | undefined,
  enabled: boolean,
): "success" | "warning" | "danger" | "muted" {
  // An ACP agent that is not prepared reports the same fields as one still being checked.
  if (
    !enabled ||
    provider === undefined ||
    (provider.driver !== "acpRegistry" && isProviderCheckPending(provider))
  ) {
    return "muted";
  }
  switch (getProviderStatusKey({ ...provider, enabled })) {
    case "ready":
      return "success";
    case "warning":
      return "warning";
    case "error":
      // Not set up yet is a step to take, not a failure.
      return !provider.installed || provider.auth.status === "unauthenticated"
        ? "warning"
        : "danger";
    // Up.computer: an agent that is not installed is a normal state.
    case "checking":
    case "disabled":
    case "neutral":
    case "notInstalled":
      return "muted";
  }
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
  if (provider.enabled && !isProviderAvailable(provider)) {
    return {
      headline: resolve(msg({ context: "provider status" })`Unavailable`),
      detail: provider.unavailableReason ?? message ?? null,
    };
  }
  // Off on the device, but on for the selected project: nothing has checked it.
  if (provider.enabled && provider.status === "disabled") {
    return { headline: resolve(msg("Not checked yet")), detail: null };
  }
  if (!provider.enabled) {
    return {
      headline: resolve(msg({ context: "setting state" })`Off`),
      detail: message ?? resolve(msg("Turn this provider on to use it in new threads.")),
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
      headline: resolve(msg("Not installed")),
      detail: message ?? resolve(msg("This provider's command-line tool wasn't found.")),
    };
  }
  if (provider.auth.status === "unauthenticated") {
    const authLabel = providerAuthLabel(provider, resolve);
    return {
      headline: authLabel
        ? resolve(msg`Not signed in · ${{ method: authLabel }}`)
        : resolve(msg("Not signed in")),
      detail: message ?? null,
    };
  }
  if (isAntigravitySignInUnchecked(provider)) {
    return {
      headline: resolve(msg("Sign-in not checked")),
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
    const authLabel = providerAuthLabel(provider, resolve);
    return {
      headline: authLabel
        ? resolve(msg`Signed in · ${{ method: authLabel }}`)
        : resolve(msg("Signed in")),
      detail: message ?? null,
      account: authLabel,
    };
  }
  return {
    headline: resolve(msg({ context: "a provider that can be used" })`Ready`),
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
    : { headline: resolve(msg({ context: "setting state" })`Off`), detail: null };
}

/** The version a provider runs. One not installed may still name the version T3 Code would install. */
export const installedProviderVersion = (provider: ServerProvider | undefined) =>
  provider?.installed === true ? getProviderVersionLabel(provider.version) : null;

export function getProviderVersionLabel(version: string | null | undefined) {
  if (!version) return null;
  const antigravity = /^agy_acp_server_(\d{4})(\d{2})(\d{2})_\d+(?:_(\w+))?$/.exec(version);
  if (antigravity) {
    const [, year, month, day, candidate] = antigravity;
    return `${year}-${month}-${day}${candidate ? ` ${candidate}` : ""}`;
  }
  return /^\d/.test(version) ? `v${version}` : version;
}
