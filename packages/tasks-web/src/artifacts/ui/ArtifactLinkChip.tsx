import { Link } from "@tanstack/react-router";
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
import { formatRelativeTimeLabel } from "../../../../../apps/web/src/timestampFormat.ts";
import { type Artifact, type ArtifactLink, currentVersion, versionOf } from "../model.ts";
import { useArtifact, variants } from "../prototype/store.ts";
import { ArtifactAuthor, ArtifactUpdating } from "./ArtifactAuthor.tsx";
import { ArtifactKindIcon, ArtifactTags, ArtifactVersionBadge } from "./ArtifactRow.tsx";
import { useOpenArtifact } from "./openArtifact.ts";

/** An artifact link in a reply, a task or a note. `alone` means nothing else is on its line. */
export function ArtifactMarkdownLink(props: {
  readonly link: ArtifactLink;
  readonly label: string;
  readonly alone: boolean;
}) {
  const artifact = useArtifact(props.link.id);
  if (artifact && props.alone && variants.link === "card") {
    return <ArtifactLinkCard artifact={artifact} link={props.link} />;
  }
  return <ArtifactLinkChip {...props} artifact={artifact} />;
}

function ArtifactLinkChip(props: {
  readonly artifact: Artifact | undefined;
  readonly link: ArtifactLink;
  readonly label: string;
}) {
  const gt = useGT();
  const m = useMessages();
  const { linkProps } = useOpenArtifact();
  const { artifact, link } = props;
  const title = artifact?.title ?? props.label;
  const chip = (
    <ContextChip
      kind="thread"
      {...(artifact ? {} : { state: "unresolved" as const })}
      render={<Link {...linkProps(link)} draggable={false} />}
      aria-label={gt`Artifact, ${{ title }}`}
      className="no-underline"
      data-artifact-chip={link.id}
    >
      <ArtifactKindIcon kind={artifact?.kind} />
      <ContextChipLabel>{title}</ContextChipLabel>
      {link.version === null ? null : (
        <span className="shrink-0 tabular-nums opacity-70">v{link.version}</span>
      )}
    </ContextChip>
  );
  if (!artifact) return chip;
  const version = versionOf(artifact, link.version);
  return (
    <Tooltip>
      <TooltipTrigger render={chip} />
      <ThreadHoverCardPopup side="top">
        <ThreadHoverCard title={artifact.title}>
          <div className="flex items-center gap-1.5">
            <span className="tabular-nums">v{version.number}</span>
            {version.number === currentVersion(artifact).number ? <span>{gt`Latest`}</span> : null}
            <ArtifactTags tags={artifact.tags} />
          </div>
          <div className="text-foreground/75">{version.summary}</div>
          <div className="flex items-center gap-1.5">
            <ArtifactAuthor author={version.author} size={12} />
            <span>{formatRelativeTimeLabel(version.createdAt, undefined, m)}</span>
          </div>
        </ThreadHoverCard>
      </ThreadHoverCardPopup>
    </Tooltip>
  );
}

/** Option D3 B: a card in place of a link that stands alone on its line. */
function ArtifactLinkCard(props: { readonly artifact: Artifact; readonly link: ArtifactLink }) {
  const m = useMessages();
  const { linkProps } = useOpenArtifact();
  const { artifact, link } = props;
  const version = versionOf(artifact, link.version);
  return (
    <Link
      {...linkProps(link)}
      draggable={false}
      className="my-1 flex w-full max-w-md items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 text-foreground no-underline transition-colors hover:bg-accent/60"
      data-artifact-card={link.id}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-foreground/6 text-muted-foreground">
        <ArtifactKindIcon kind={artifact.kind} className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-5 font-medium text-foreground">
          {artifact.title}
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
          {artifact.updating && link.version === null ? (
            <ArtifactUpdating name={artifact.updating.name} next={version.number + 1} />
          ) : (
            <>
              <ArtifactTags tags={artifact.tags} />
              <span className="truncate">
                {formatRelativeTimeLabel(version.createdAt, undefined, m)}
              </span>
            </>
          )}
        </span>
      </span>
      {link.version === null ? (
        <ArtifactVersionBadge artifact={artifact} />
      ) : (
        <span className="text-xs text-muted-foreground tabular-nums">v{link.version}</span>
      )}
    </Link>
  );
}
