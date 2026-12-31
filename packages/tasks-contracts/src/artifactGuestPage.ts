import { GuestShareId, IsoDateTime } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";

import { ArtifactAssetName, ArtifactKind, ArtifactVersionNumber } from "./v1/artifacts.ts";

// What the guest's browser and the owner's computer say to each other. It is not an RPC group: a
// guest has no session, so no RPC, WebSocket or MCP path takes what a guest link gives out.

export const ARTIFACT_GUEST_ROUTE_PREFIX = "/api/extensions/upcomputer.tasks/artifact-guest";
/** Names the link, in the page's address and in every request. */
export const ARTIFACT_GUEST_PARAM = "artifact";
/** One cookie per link, so a guest keeps every link they opened on a computer. */
export const artifactGuestCookieName = (linkId: string) => `up_artifact_guest_${linkId}`;

/** The link and what it shows, sent first and again whenever one of these changes. */
export const ArtifactGuestView = Schema.Struct({
  linkId: GuestShareId,
  title: Schema.String,
  kind: ArtifactKind,
  version: ArtifactVersionNumber,
  /** Goes up when the owner kept or discarded what the guest did: the page starts again. */
  round: Schema.Int,
  expiresAt: IsoDateTime,
});
export type ArtifactGuestView = typeof ArtifactGuestView.Type;

export const ArtifactGuestEvent = Schema.Union([
  Schema.Struct({ type: Schema.Literal("view"), view: ArtifactGuestView }),
  Schema.Struct({ type: Schema.Literal("ended") }),
]);
export type ArtifactGuestEvent = typeof ArtifactGuestEvent.Type;

/** The latest version with the guest's own input over the owner's state. */
export const ArtifactGuestPage = Schema.Struct({
  version: ArtifactVersionNumber,
  round: Schema.Int,
  content: Schema.String,
  data: Schema.NullOr(Schema.String),
  state: Schema.NullOr(Schema.String),
  assets: Schema.Array(ArtifactAssetName),
});
export type ArtifactGuestPage = typeof ArtifactGuestPage.Type;

export const ArtifactGuestSave = Schema.Struct({
  round: Schema.Int,
  patch: Schema.Record(Schema.String, Schema.Json),
});
export type ArtifactGuestSave = typeof ArtifactGuestSave.Type;
