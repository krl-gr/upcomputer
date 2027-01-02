import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { managedCapabilityDenial } from "@t3tools/contracts/managedPolicy";
import type { ServerConfig } from "@t3tools/contracts/server";
import type {
  Artifact,
  ArtifactGuestDecision,
  ArtifactGuestInput,
} from "@t3tools/tasks-contracts/v1";

import type { ArtifactPage, createArtifactStore } from "./artifactStore.ts";

/** As `canShareWithGuest` for chats, with the artifacts' own switch in Settings > Labs. */
export const canShareArtifacts = (
  permitted: boolean,
  config:
    | {
        readonly settings: Pick<ServerConfig["settings"], "artifactGuestLinksEnabled">;
        readonly managedPolicy?: ServerConfig["managedPolicy"];
      }
    | undefined,
): boolean =>
  permitted &&
  config?.settings.artifactGuestLinksEnabled === true &&
  managedCapabilityDenial(config.managedPolicy, "connect") === undefined;

/** What the owner sees of an artifact's guest link; null when there is nothing to show. */
export interface ArtifactGuestStatus {
  /** `changed`: something the guest did waits for the owner, also after the link ended. */
  readonly kind: "changed" | "open";
  /** Null while nobody opened the link. */
  readonly guestName: string | null;
  /** The link still works, so there is something to stop. */
  readonly open: boolean;
  readonly expiresAt: string;
}

/** `expired` is asked of a clock by the caller, which draws again when it changes. */
export function artifactGuestStatus(
  { guestLink }: Pick<Artifact, "guestLink">,
  expired: boolean,
): ArtifactGuestStatus | null {
  if (!guestLink) return null;
  const { guestName, expiresAt, endedAt, changed } = guestLink;
  const open = endedAt === null && !expired;
  if (!changed && !open) return null;
  return { kind: changed ? "changed" : "open", guestName, open, expiresAt };
}

/** The page as the guest has it: what they did over the owner's own state. */
export const withGuestInput = (
  page: ArtifactPage,
  { patch }: ArtifactGuestInput,
): ArtifactPage => ({
  ...page,
  version: {
    ...page.version,
    state: JSON.stringify({
      ...(page.version.state === null ? {} : (JSON.parse(page.version.state) as object)),
      ...patch,
    }),
  },
});

/**
 * Keeps or discards what the owner looked at. When the guest did more since, nothing is decided
 * and all of it comes back for another look.
 */
export async function decideGuestInput(
  store: Pick<ReturnType<typeof createArtifactStore>, "readGuestInput" | "resolveGuestInput">,
  { environmentId, id }: Pick<Artifact, "id"> & { readonly environmentId: EnvironmentId },
  { linkId, revision }: ArtifactGuestInput,
  decision: ArtifactGuestDecision,
): Promise<{ readonly newer: ArtifactGuestInput | null }> {
  try {
    await store.resolveGuestInput(environmentId, { id, linkId, revision, decision });
    return { newer: null };
  } catch (error) {
    if ((error as { readonly code?: unknown }).code !== "artifact_guest_input_changed") throw error;
    return { newer: await store.readGuestInput({ environmentId, id }) };
  }
}
