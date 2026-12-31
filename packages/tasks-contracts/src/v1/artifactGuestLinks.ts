import { GuestShareId, IsoDateTime, TrimmedNonEmptyString } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";

/** The most one guest's input may hold, as JSON. A bot reads it, so it stays well under the page's own limit. */
export const ARTIFACT_GUEST_MAX_STATE_LENGTH = 64 * 1024;
/** How often one link may save: this many times in each window. */
export const ARTIFACT_GUEST_WRITE_LIMIT = 30;
export const ARTIFACT_GUEST_WRITE_WINDOW_MS = 10_000;

/**
 * The guest link of an artifact, on the artifact itself so every list can mark it. It is there
 * while the link is open, and after that for as long as the guest's input waits for the owner.
 */
export const ArtifactGuestLink = Schema.Struct({
  id: GuestShareId,
  /** Null until someone opened the link and gave a name. */
  guestName: Schema.NullOr(Schema.String),
  expiresAt: IsoDateTime,
  endedAt: Schema.NullOr(IsoDateTime),
  /** The guest did something in the page that the owner neither kept nor discarded. */
  changed: Schema.Boolean,
});
export type ArtifactGuestLink = typeof ArtifactGuestLink.Type;

export const ArtifactGuestLinkCreated = Schema.Struct({ url: TrimmedNonEmptyString });

/** What the guest did, apart from the owner's own state. */
export const ArtifactGuestInput = Schema.Struct({
  linkId: GuestShareId,
  guestName: Schema.String,
  /** Top-level keys the guest set, over the owner's state. */
  patch: Schema.Record(Schema.String, Schema.Json),
  /** Goes up with each write, so the owner keeps exactly what was on screen. */
  revision: Schema.Int,
});
export type ArtifactGuestInput = typeof ArtifactGuestInput.Type;

export const ArtifactGuestDecision = Schema.Literals(["keep", "discard"]);
export type ArtifactGuestDecision = typeof ArtifactGuestDecision.Type;
