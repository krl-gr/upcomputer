import {
  getProviderVersionLabel,
  type ProviderStatusKey,
} from "@t3tools/client-runtime/provider-status";
import {
  hasOneClickUpdateProviderCandidate,
  isProviderUpdateCandidate,
} from "@t3tools/client-runtime/provider-update-all";
import type {
  ServerProvider,
  ServerProviderCompatibilityAdvisory,
} from "@t3tools/contracts/server";
import { mSource, msg } from "gt-react";

import type { MessageResolver } from "../../i18n/messages";

export const PROVIDER_STATUS_STYLES = {
  // UpComputer: not reported yet, or its first check is still running.
  checking: {
    dot: "bg-muted-foreground/50",
  },
  disabled: {
    dot: "bg-muted-foreground/50",
  },
  error: {
    dot: "bg-destructive",
  },
  neutral: {
    dot: "bg-muted-foreground",
  },
  // UpComputer: an agent that is not installed is a normal state, not an error.
  notInstalled: {
    dot: "bg-muted-foreground/50",
  },
  ready: {
    dot: "bg-success",
  },
  warning: {
    dot: "bg-warning",
  },
} as const satisfies Record<ProviderStatusKey, { readonly dot: string }>;
const MANAGED_OPENCODE_BINARY = /[\\/]tools[\\/]opencode[\\/]([^\\/]+)[\\/]opencode(?:\.exe)?$/;

/** UpComputer: its server offers no update for this copy; app releases move the pin. */
export const isManagedOpenCodeBinaryPath = (binaryPath: string) =>
  MANAGED_OPENCODE_BINARY.test(binaryPath);

/**
 * UpComputer: the OpenCode the desktop app installs for a new user, at
 * `<home>/tools/opencode/<version>/opencode`, is a 1.x release the app pins and
 * tests, so OpenCode's "Limited support" note for 1.x is not shown for it.
 */
export function withoutManagedOpenCodeNote(
  provider: ServerProvider | undefined,
  binaryPath: string,
): ServerProvider | undefined {
  if (
    provider?.driver !== "opencode" ||
    provider.compatibilityAdvisory?.status !== "graceful" ||
    MANAGED_OPENCODE_BINARY.exec(binaryPath)?.[1] !== provider.version
  ) {
    return provider;
  }
  const { compatibilityAdvisory: _note, ...rest } = provider;
  return rest;
}

/** UpComputer: the oldest version with full support, from the recommendation or a `>=` range. */
function providerCompatibilityFloor(
  compatibility: Pick<
    ServerProviderCompatibilityAdvisory,
    "recommendedVersion" | "recommendedRange"
  >,
): string | null {
  if (compatibility.recommendedVersion) return compatibility.recommendedVersion;
  return /^>=\s*(\d[\w.+-]*)$/.exec(compatibility.recommendedRange?.trim() ?? "")?.[1] ?? null;
}

/** UpComputer: the row names Update all only when that button updates this install. */
export function providerRowCanUpdateAll(
  provider: ServerProvider | undefined,
  providers: ReadonlyArray<ServerProvider>,
): boolean {
  return (
    provider !== undefined &&
    isProviderUpdateCandidate(provider) &&
    hasOneClickUpdateProviderCandidate(provider, providers)
  );
}

/**
 * UpComputer: the provider row's note for an old version: the version to reach and how,
 * rather than a bare "Incompatible". When updating cannot help, the plain status stays.
 */
export function providerCompatibilityRowHint(
  compatibility: ServerProviderCompatibilityAdvisory,
  canUpdateAll: boolean,
  resolve: MessageResolver = mSource,
): string {
  const latestIsIncompatible =
    compatibility.latestVersionStatus === "broken" ||
    compatibility.latestVersionStatus === "unsupported";
  const floor = providerCompatibilityFloor(compatibility);
  const plain =
    compatibility.status === "broken"
      ? resolve(msg("Incompatible"))
      : compatibility.status === "unsupported"
        ? resolve(msg("Unsupported"))
        : resolve(msg("Limited support"));
  if (latestIsIncompatible || floor === null) return plain;
  const version = getProviderVersionLabel(floor) ?? floor;
  const update = canUpdateAll
    ? resolve(msg`Update to ${{ version }} or newer with Update all`)
    : resolve(msg`Update to ${{ version }} or newer`);
  return compatibility.status === "graceful"
    ? resolve(msg`Limited support. ${{ update }}`)
    : update;
}
