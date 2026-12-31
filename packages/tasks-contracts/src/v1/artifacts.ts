import {
  EnvironmentId,
  GuestShareId,
  IsoDateTime,
  ProjectId,
  RunId,
  ThreadId,
  TrimmedNonEmptyString,
} from "@t3tools/contracts/baseSchemas";
import { PreviewStreamHostSetup } from "@t3tools/contracts/preview";
import * as Schema from "effect/Schema";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import {
  ArtifactGuestDecision,
  ArtifactGuestInput,
  ArtifactGuestLink,
  ArtifactGuestLinkCreated,
} from "./artifactGuestLinks.ts";
import { TaskError, TaskTag } from "./tasks.ts";

export const ArtifactId = TrimmedNonEmptyString.pipe(Schema.brand("ArtifactId"));
export type ArtifactId = typeof ArtifactId.Type;

export const ArtifactKind = Schema.Literals(["html", "markdown"]);
export type ArtifactKind = typeof ArtifactKind.Type;

export const ArtifactTheme = Schema.Literals(["light", "dark"]);
export type ArtifactTheme = typeof ArtifactTheme.Type;

const MIB = 1024 * 1024;
export const ARTIFACT_MAX_CONTENT_LENGTH = 2 * MIB;
export const ARTIFACT_MAX_DATA_LENGTH = MIB;
export const ARTIFACT_MAX_STATE_LENGTH = MIB / 4;
export const ARTIFACT_MAX_ASSET_BYTES = 5 * MIB;
/** A page is one document with every file in it, so a phone holds them all in memory while it is open. */
export const ARTIFACT_MAX_ASSETS_BYTES = 48 * MIB;
export const ARTIFACT_MAX_ASSETS = 200;
export const ARTIFACT_MAX_TITLE_LENGTH = 200;
export const ARTIFACT_MAX_TAGS = 20;
export const ARTIFACT_LIST_LIMIT = 500;

export const ArtifactTitle = TrimmedNonEmptyString.check(
  Schema.isMaxLength(ARTIFACT_MAX_TITLE_LENGTH),
);
export const ArtifactTags = Schema.Array(TaskTag).check(Schema.isMaxLength(ARTIFACT_MAX_TAGS));
export const ArtifactContent = Schema.String.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(ARTIFACT_MAX_CONTENT_LENGTH),
);
export const ArtifactData = Schema.String.check(Schema.isMaxLength(ARTIFACT_MAX_DATA_LENGTH));
export const ArtifactSummary = Schema.String.check(Schema.isMaxLength(500));
/** What a page writes as `asset:<name>`, so it holds no character that ends a URL. */
export const ArtifactAssetName = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/),
);
export const ArtifactVersionNumber = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

/** Who wrote a version: a bot, a worker, a plain chat's agent, or the person (a restore). */
export const ArtifactAuthor = Schema.Struct({
  kind: Schema.Literals(["bot", "worker", "agent", "user"]),
  /** The bot's or worker's agent id; null for a plain chat and the person. */
  id: Schema.NullOr(Schema.String),
  name: Schema.String,
});
export type ArtifactAuthor = typeof ArtifactAuthor.Type;

export const ArtifactAsset = Schema.Struct({
  name: ArtifactAssetName,
  mediaType: Schema.String,
  size: Schema.Number,
  /** SHA-256 of the bytes, which versions with the same file share on disk. */
  hash: Schema.String,
});
export type ArtifactAsset = typeof ArtifactAsset.Type;

export const Artifact = Schema.Struct({
  id: ArtifactId,
  projectId: ProjectId,
  title: ArtifactTitle,
  tags: ArtifactTags,
  kind: ArtifactKind,
  currentVersion: ArtifactVersionNumber,
  createdBy: ArtifactAuthor,
  sourceThreadId: Schema.NullOr(ThreadId),
  sourceRunId: Schema.NullOr(RunId),
  archivedAt: Schema.NullOr(IsoDateTime),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
  /** Who made the current version and why, so a list needs no version read. */
  lastChange: Schema.Struct({
    author: ArtifactAuthor,
    summary: ArtifactSummary,
    createdAt: IsoDateTime,
  }),
  /** Missing from a server that predates guest links for artifacts. */
  guestLink: Schema.optional(Schema.NullOr(ArtifactGuestLink)),
});
export type Artifact = typeof Artifact.Type;

/** One row of the version history, without what the page holds. */
export const ArtifactVersionInfo = Schema.Struct({
  artifactId: ArtifactId,
  version: ArtifactVersionNumber,
  author: ArtifactAuthor,
  summary: ArtifactSummary,
  createdAt: IsoDateTime,
});
export type ArtifactVersionInfo = typeof ArtifactVersionInfo.Type;

/** A saved version. Only `state` changes later: it is what the person did in the page. */
export const ArtifactVersion = Schema.Struct({
  ...ArtifactVersionInfo.fields,
  content: Schema.String,
  data: Schema.NullOr(Schema.String),
  /** A JSON object, or null while nothing was saved. */
  state: Schema.NullOr(Schema.String),
  assets: Schema.Array(ArtifactAsset),
});
export type ArtifactVersion = typeof ArtifactVersion.Type;

export const ArtifactListInput = Schema.Struct({
  projectId: Schema.optional(ProjectId),
  /** Only what was made in this chat. A server that predates this lists every chat's. */
  sourceThreadId: Schema.optional(ThreadId),
  /** Every tag must be on the artifact. */
  tags: Schema.optional(ArtifactTags),
  /** Matches titles and tags, without regard to case. */
  query: Schema.optional(Schema.String),
  includeArchived: Schema.optional(Schema.Boolean),
  limit: Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: ARTIFACT_LIST_LIMIT })),
  ),
});
export type ArtifactListInput = typeof ArtifactListInput.Type;

/** A file for a version to bundle; the name's extension gives its type. */
export const ArtifactAssetInput = Schema.Struct({
  name: ArtifactAssetName,
  base64: Schema.String,
});
export type ArtifactAssetInput = typeof ArtifactAssetInput.Type;

export const ArtifactCreateInput = Schema.Struct({
  projectId: ProjectId,
  title: ArtifactTitle,
  kind: ArtifactKind,
  content: ArtifactContent,
  data: Schema.optional(ArtifactData),
  tags: Schema.optional(ArtifactTags),
  assets: Schema.optional(Schema.Array(ArtifactAssetInput)),
  summary: Schema.optional(ArtifactSummary),
});
export type ArtifactCreateInput = typeof ArtifactCreateInput.Type;

/**
 * Fields left out keep their value. A change to the page's parts makes the next version; a new
 * title or new tags alone do not.
 */
export const ArtifactUpdateInput = Schema.Struct({
  id: ArtifactId,
  /** The version the change was made from. An older one is refused with `ArtifactConflict`. */
  baseVersion: ArtifactVersionNumber,
  title: Schema.optional(ArtifactTitle),
  tags: Schema.optional(ArtifactTags),
  content: Schema.optional(ArtifactContent),
  /** An empty string removes the data. */
  data: Schema.optional(ArtifactData),
  /** Replaces what the page saved. Left out, the state moves on to the new version. */
  state: Schema.optional(Schema.Record(Schema.String, Schema.Json)),
  /** Added to the version's files; a file of the same name is replaced. */
  assets: Schema.optional(Schema.Array(ArtifactAssetInput)),
  summary: Schema.optional(ArtifactSummary),
});
export type ArtifactUpdateInput = typeof ArtifactUpdateInput.Type;

const versionInput = Schema.Struct({ id: ArtifactId, version: ArtifactVersionNumber });

export const ArtifactRestoreInput = Schema.Struct({
  ...versionInput.fields,
  baseVersion: ArtifactVersionNumber,
});
export type ArtifactRestoreInput = typeof ArtifactRestoreInput.Type;

export const ArtifactStateInput = Schema.Struct({
  ...versionInput.fields,
  /** Top-level keys to write over the saved state, as `upArtifact.setState` takes them. */
  patch: Schema.Record(Schema.String, Schema.Json),
  /**
   * The page followed the latest version, so the patch also goes into the current one when
   * someone saved it meanwhile, as while this client was offline.
   */
  latest: Schema.optional(Schema.Boolean),
});
export type ArtifactStateInput = typeof ArtifactStateInput.Type;

/** Keeps the guest's input as the next version, or drops it. Refused when the guest did more since. */
export const ArtifactGuestResolveInput = Schema.Struct({
  id: ArtifactId,
  linkId: GuestShareId,
  revision: Schema.Int,
  decision: ArtifactGuestDecision,
});
export type ArtifactGuestResolveInput = typeof ArtifactGuestResolveInput.Type;

export const ArtifactThumbnailInput = Schema.Struct({
  ...versionInput.fields,
  theme: ArtifactTheme,
  /** The client shows an `ArtifactPreviewSetup`. Without this it gets null instead, as before. */
  setup: Schema.optional(Schema.Boolean),
});
export type ArtifactThumbnailInput = typeof ArtifactThumbnailInput.Type;

export const ArtifactFile = Schema.Struct({ mediaType: Schema.String, base64: Schema.String });
export type ArtifactFile = typeof ArtifactFile.Type;

/** No thumbnail until the person runs a command on the server's computer. */
export const ArtifactPreviewSetup = Schema.Struct({ setup: PreviewStreamHostSetup });
export type ArtifactPreviewSetup = typeof ArtifactPreviewSetup.Type;

/** `baseVersion` was not the current version: someone else saved first. Nothing was changed. */
export class ArtifactConflict extends Schema.TaggedError<ArtifactConflict>()("ArtifactConflict", {
  artifactId: ArtifactId,
  baseVersion: ArtifactVersionNumber,
  currentVersion: ArtifactVersionNumber,
  content: Schema.String,
  data: Schema.NullOr(Schema.String),
}) {
  override get message(): string {
    return `This artifact is at version ${this.currentVersion} now, not ${this.baseVersion}. Nothing was saved.`;
  }
}

/** What changed; `sync` starts a stream and follows a gap, and means "read everything again". */
export const ArtifactChange = Schema.Struct({
  kind: Schema.Literals(["sync", "changed"]),
  sequence: Schema.Number,
  artifactIds: Schema.Array(ArtifactId),
  /** The one just created, and the chat it came from. */
  created: Schema.optional(
    Schema.Struct({
      artifactId: ArtifactId,
      threadId: Schema.NullOr(ThreadId),
      title: ArtifactTitle,
    }),
  ),
});
export type ArtifactChange = typeof ArtifactChange.Type;

export const ARTIFACTS_RPC_NAMESPACE = "upcomputer.artifacts.v1";
export const ARTIFACTS_RPC_METHODS = {
  list: `${ARTIFACTS_RPC_NAMESPACE}.list`,
  get: `${ARTIFACTS_RPC_NAMESPACE}.get`,
  getVersion: `${ARTIFACTS_RPC_NAMESPACE}.getVersion`,
  listVersions: `${ARTIFACTS_RPC_NAMESPACE}.listVersions`,
  create: `${ARTIFACTS_RPC_NAMESPACE}.create`,
  update: `${ARTIFACTS_RPC_NAMESPACE}.update`,
  restoreVersion: `${ARTIFACTS_RPC_NAMESPACE}.restoreVersion`,
  updateState: `${ARTIFACTS_RPC_NAMESPACE}.updateState`,
  setArchived: `${ARTIFACTS_RPC_NAMESPACE}.setArchived`,
  thumbnail: `${ARTIFACTS_RPC_NAMESPACE}.thumbnail`,
  asset: `${ARTIFACTS_RPC_NAMESPACE}.asset`,
  subscribe: `${ARTIFACTS_RPC_NAMESPACE}.subscribe`,
  createGuestLink: `${ARTIFACTS_RPC_NAMESPACE}.createGuestLink`,
  endGuestLink: `${ARTIFACTS_RPC_NAMESPACE}.endGuestLink`,
  guestInput: `${ARTIFACTS_RPC_NAMESPACE}.guestInput`,
  resolveGuestInput: `${ARTIFACTS_RPC_NAMESPACE}.resolveGuestInput`,
} as const;

const idInput = Schema.Struct({ id: ArtifactId });
const writeError = Schema.Union([TaskError, ArtifactConflict]);

export const ArtifactsRpcGroup = RpcGroup.make(
  Rpc.make(ARTIFACTS_RPC_METHODS.list, {
    payload: ArtifactListInput,
    success: Schema.Array(Artifact),
    error: TaskError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.get, { payload: idInput, success: Artifact, error: TaskError }),
  Rpc.make(ARTIFACTS_RPC_METHODS.getVersion, {
    payload: versionInput,
    success: ArtifactVersion,
    error: TaskError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.listVersions, {
    payload: idInput,
    /** Newest first. */
    success: Schema.Array(ArtifactVersionInfo),
    error: TaskError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.create, {
    payload: ArtifactCreateInput,
    success: Artifact,
    error: TaskError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.update, {
    payload: ArtifactUpdateInput,
    success: Artifact,
    error: writeError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.restoreVersion, {
    payload: ArtifactRestoreInput,
    success: Artifact,
    error: writeError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.updateState, { payload: ArtifactStateInput, error: TaskError }),
  Rpc.make(ARTIFACTS_RPC_METHODS.setArchived, {
    payload: Schema.Struct({ ...idInput.fields, archived: Schema.Boolean }),
    success: Artifact,
    error: TaskError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.thumbnail, {
    payload: ArtifactThumbnailInput,
    /** Null when this server cannot make one now, as while its browser is being installed. */
    success: Schema.NullOr(Schema.Union([ArtifactFile, ArtifactPreviewSetup])),
    error: TaskError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.asset, {
    payload: Schema.Struct({ ...versionInput.fields, name: ArtifactAssetName }),
    success: ArtifactFile,
    error: TaskError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.subscribe, {
    payload: Schema.Struct({}),
    success: ArtifactChange,
    error: TaskError,
    stream: true,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.createGuestLink, {
    payload: idInput,
    success: ArtifactGuestLinkCreated,
    error: TaskError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.endGuestLink, { payload: idInput, error: TaskError }),
  Rpc.make(ARTIFACTS_RPC_METHODS.guestInput, {
    payload: idInput,
    /** Null when nothing waits. */
    success: Schema.NullOr(ArtifactGuestInput),
    error: TaskError,
  }),
  Rpc.make(ARTIFACTS_RPC_METHODS.resolveGuestInput, {
    payload: ArtifactGuestResolveInput,
    success: Artifact,
    error: TaskError,
  }),
);

/** An artifact named in Markdown: the latest version, or one pinned with `@v2`. */
export interface ArtifactLink {
  readonly id: ArtifactId;
  readonly version: number | null;
  /** The computer that holds it. Without one it is on the computer of the chat or task around it. */
  readonly environmentId?: EnvironmentId;
}

/** What a link is written from; `environmentId` only when the link may be read on another computer. */
interface ArtifactLinkParts {
  readonly id: string;
  readonly version: number | null;
  readonly environmentId?: string | undefined;
}

// An id never holds a bare slash, so a server from before computers in links finds no artifact
// here, rather than another one.
const LINK = /^artifact:\/\/(?:([^\s/?#@]+)\/)?([^\s/?#@]+)(?:@v([1-9]\d{0,8}))?$/i;

const linkOf = (
  environmentId: string | undefined,
  id: string | undefined,
  version: number,
): ArtifactLink | null =>
  id?.trim()
    ? {
        id: ArtifactId.make(id.trim()),
        version: Number.isInteger(version) && version > 0 ? version : null,
        ...(environmentId?.trim()
          ? { environmentId: EnvironmentId.make(environmentId.trim()) }
          : {}),
      }
    : null;

/**
 * Reads `artifact://<id>`, `artifact://<computer>/<id>`, either with `@v2`, and the app's own
 * `/artifacts?artifact=<computer>:<id>&v=2`.
 */
export function parseArtifactHref(href: string): ArtifactLink | null {
  const [, environmentId, id, version] = LINK.exec(href) ?? [];
  if (id !== undefined) {
    try {
      return linkOf(
        environmentId === undefined ? undefined : decodeURIComponent(environmentId),
        decodeURIComponent(id),
        Number(version),
      );
    } catch {
      return null;
    }
  }
  if (!href.startsWith("/artifacts?")) return null;
  const params = new URLSearchParams(href.slice("/artifacts?".length).split("#", 1)[0]);
  const key = params.get("artifact") ?? "";
  const colon = key.lastIndexOf(":");
  return linkOf(key.slice(0, Math.max(colon, 0)), key.slice(colon + 1), Number(params.get("v")));
}

export const artifactHref = ({ id, version, environmentId }: ArtifactLinkParts) =>
  `artifact://${environmentId === undefined ? "" : `${encodeURIComponent(environmentId)}/`}${encodeURIComponent(id)}${version === null ? "" : `@v${version}`}`;

/** The parts of a link read on `reader`'s computer: they name the artifact's own only when it is another. */
export const artifactLinkFrom = (
  reader: string,
  { environmentId, ...link }: ArtifactLinkParts & { readonly environmentId: string },
): ArtifactLinkParts => (environmentId === reader ? link : { ...link, environmentId });

/** The link an agent puts in a reply or a task: `[Weekly metrics](artifact://…)`. */
export const artifactMarkdownLink = (link: ArtifactLinkParts, title: string) =>
  `[${title.replace(/[\\[\]`<]/g, "\\$&")}](${artifactHref(link)})`;

const MARKDOWN_LINK = /\[((?:\\.|[^\\[\]])+)\]\((artifact:\/\/[^\s)]+)\)/gi;

export interface ArtifactLinkOccurrence {
  readonly link: ArtifactLink;
  readonly title: string;
  readonly source: string;
  readonly start: number;
  readonly end: number;
}

/** A text for a line that shows no chips: each artifact link as its title. */
export const artifactLinksToPlainText = (text: string) =>
  collectArtifactLinks(text).reduceRight(
    (rest, { start, end, title }) => rest.slice(0, start) + title + rest.slice(end),
    text,
  );

/** The artifact links written in a text as `artifactMarkdownLink` writes them. */
export function collectArtifactLinks(text: string): ArtifactLinkOccurrence[] {
  return [...text.matchAll(MARKDOWN_LINK)].flatMap((match) => {
    const [source, label = "", href = ""] = match;
    const link = parseArtifactHref(href);
    return link === null
      ? []
      : [
          {
            link,
            title: label.replace(/\\(.)/g, "$1"),
            source,
            start: match.index,
            end: match.index + source.length,
          },
        ];
  });
}
