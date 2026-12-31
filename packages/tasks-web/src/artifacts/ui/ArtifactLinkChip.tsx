import type { ReactNode } from "react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { Link } from "@tanstack/react-router";
import {
  type ArtifactLink,
  artifactMarkdownLink,
  type ArtifactVersionInfo,
} from "@t3tools/tasks-contracts/v1";
import { useGT, useMessages } from "gt-react";

import {
  ContextChip,
  ContextChipLabel,
} from "../../../../../apps/web/src/components/ContextChip.tsx";
import {
  ThreadHoverCard,
  ThreadHoverCardPopup,
} from "../../../../../apps/web/src/components/ThreadHoverCard.tsx";
import { Tooltip, TooltipTrigger } from "../../../../../apps/web/src/components/ui/tooltip.tsx";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import { type ScopedArtifact, useArtifact, useArtifactHistory } from "../artifactData.ts";
import { ArtifactAuthor } from "./ArtifactAuthor.tsx";
import { ArtifactKindIcon, ArtifactTags } from "./ArtifactRow.tsx";
import { useOpenArtifact } from "./openArtifact.ts";

/** An artifact link in a reply, a task or a note: its current title, and a card on hover. */
export function ArtifactMarkdownLink(props: {
  readonly environmentId: EnvironmentId;
  readonly link: ArtifactLink;
  readonly label: string;
}) {
  const gt = useGT();
  const { linkProps } = useOpenArtifact();
  const { environmentId, link } = props;
  const { artifact, missing } = useArtifact({ environmentId, ...link });
  const title = artifact?.title ?? props.label;
  const holder = artifact?.environmentId ?? link.environmentId ?? environmentId;
  const target = { ...link, environmentId: holder };
  // A copy may be pasted into a chat on any computer; the link as written, or one found elsewhere, says where.
  const copied = link.environmentId === undefined && holder === environmentId ? link : target;
  const chip = (
    <ContextChip
      kind="thread"
      {...(missing ? { state: "unresolved" as const } : {})}
      render={<Link {...linkProps(target)} draggable={false} />}
      aria-label={gt`Artifact, ${{ title }}`}
      className="no-underline"
      data-artifact-chip={link.id}
      data-markdown-copy={artifactMarkdownLink(copied, title)}
    >
      <ArtifactKindIcon kind={artifact?.kind} />
      <ContextChipLabel>{title}</ContextChipLabel>
      {link.version === null ? null : (
        <span className="shrink-0 tabular-nums opacity-70">v{link.version}</span>
      )}
    </ContextChip>
  );
  if (!artifact) return chip;
  return (
    <Tooltip>
      <TooltipTrigger render={chip} />
      <ThreadHoverCardPopup side="top">
        <ArtifactHoverCard artifact={artifact} version={link.version} />
      </ThreadHoverCardPopup>
    </Tooltip>
  );
}

/** The version a link opens: its number, tags, last change and author. */
export function ArtifactHoverCard(props: {
  readonly artifact: ScopedArtifact;
  readonly version: number | null;
}) {
  const { artifact, version } = props;
  if (version === null || version === artifact.currentVersion) {
    return (
      <Card artifact={artifact} version={artifact.currentVersion} change={artifact.lastChange} />
    );
  }
  return <PinnedHoverCard artifact={artifact} version={version} />;
}

function PinnedHoverCard(props: { readonly artifact: ScopedArtifact; readonly version: number }) {
  const { artifact, version } = props;
  const history = useArtifactHistory({
    environmentId: artifact.environmentId,
    id: artifact.id,
    version: artifact.currentVersion,
  });
  const change = history?.value?.find((entry) => entry.version === version);
  return <Card artifact={artifact} version={version} change={change} />;
}

function Card(props: {
  readonly artifact: ScopedArtifact;
  readonly version: number;
  readonly change: Pick<ArtifactVersionInfo, "author" | "summary" | "createdAt"> | undefined;
}): ReactNode {
  const gt = useGT();
  const m = useMessages();
  const { artifact, change } = props;
  return (
    <ThreadHoverCard title={artifact.title}>
      <div className="flex items-center gap-1.5">
        <span className="tabular-nums">v{props.version}</span>
        {props.version === artifact.currentVersion ? <span>{gt`Latest`}</span> : null}
        <ArtifactTags tags={artifact.tags} />
      </div>
      {change ? (
        <>
          {change.summary ? <div className="text-foreground/75">{change.summary}</div> : null}
          <div className="flex items-center gap-1.5">
            <ArtifactAuthor
              author={change.author}
              environmentId={artifact.environmentId}
              size={12}
            />
            <span>{formatRelativeTimeLabel(change.createdAt, m)}</span>
          </div>
        </>
      ) : null}
    </ThreadHoverCard>
  );
}
