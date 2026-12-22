import type { BotAppearance } from "@t3tools/tasks-contracts/v1";

export type ArtifactKind = "html" | "markdown";

/** Who wrote a version: a bot, a worker, or the person (a restore). */
export interface ArtifactAuthor {
  readonly kind: "bot" | "worker" | "user";
  readonly id: string;
  readonly name: string;
  readonly appearance?: BotAppearance;
}

export interface ArtifactVersion {
  readonly number: number;
  readonly content: string;
  /** Structured data beside the page. Without it the viewer has no Data view. */
  readonly data?: unknown;
  readonly author: ArtifactAuthor;
  readonly summary: string;
  readonly createdAt: string;
}

export interface Artifact {
  readonly id: string;
  readonly title: string;
  readonly projectName: string;
  readonly tags: ReadonlyArray<string>;
  readonly kind: ArtifactKind;
  /** Oldest first, so the last one is current. */
  readonly versions: ReadonlyArray<ArtifactVersion>;
  /** The bot writing the next version right now. */
  readonly updating?: ArtifactAuthor;
  readonly archivedAt: string | null;
}

export const currentVersion = (artifact: Artifact) => artifact.versions.at(-1)!;

export const versionOf = (artifact: Artifact, number: number | null) =>
  artifact.versions.find((version) => version.number === number) ?? currentVersion(artifact);

/**
 * An artifact link in markdown, as the bots' tools return it: `/artifacts?artifact=<id>`, with
 * `&v=2` when it is pinned to a version. The page route has the same shape.
 */
export interface ArtifactLink {
  readonly id: string;
  readonly version: number | null;
}

export function parseArtifactHref(href: string): ArtifactLink | null {
  if (!href.startsWith("/artifacts?")) return null;
  const params = new URLSearchParams(href.slice("/artifacts?".length).split("#", 1)[0]);
  const id = params.get("artifact")?.trim();
  const version = Number(params.get("v"));
  return id ? { id, version: Number.isInteger(version) && version > 0 ? version : null } : null;
}

export const artifactHref = (link: ArtifactLink) =>
  `/artifacts?artifact=${encodeURIComponent(link.id)}${link.version === null ? "" : `&v=${link.version}`}`;
