import { FileTextIcon, ShapesIcon, UserIcon } from "lucide-react";
import { useGT, useMessages } from "gt-react";
import type { ArtifactGuestStatus } from "@t3tools/tasks-client/artifacts/guestLinks";
import type { ArtifactKind } from "@t3tools/tasks-contracts/v1";

import { composerArtifactDragProps } from "../../../../../apps/web/src/components/chat/composerTaskDrag.ts";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "../../../../../apps/web/src/components/ui/tooltip.tsx";
import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import { ROW_CLASS, ROW_HOVER_CLASS, ROW_TITLE_CLASS } from "../../planner/ui/rowShell.ts";
import { ProjectTile } from "../../ui/AgentTaskCard.tsx";
import type { TasksWebProject } from "../../ui/shared.ts";
import type { ScopedArtifact } from "../artifactData.ts";
import { useArtifactGuestStatus } from "../guest/guestShare.ts";
import { ArtifactAuthor } from "./ArtifactAuthor.tsx";
import { ArtifactContextMenu } from "./ArtifactContextMenu.tsx";

/** Tags as the task card draws them, two at most, the rest in the tooltip. */
export function ArtifactTags(props: {
  readonly tags: ReadonlyArray<string>;
  readonly className?: string;
}) {
  if (props.tags.length === 0) return null;
  const hidden = props.tags.length - 2;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className={cn("flex shrink-0 gap-1", props.className)} data-artifact-tags="" />
        }
      >
        {props.tags.slice(0, 2).map((tag) => (
          <span key={tag} className="rounded-sm bg-foreground/6 px-1">
            {tag}
          </span>
        ))}
        {hidden > 0 ? <span className="rounded-sm bg-foreground/6 px-1">+{hidden}</span> : null}
      </TooltipTrigger>
      <TooltipPopup>{props.tags.join(", ")}</TooltipPopup>
    </Tooltip>
  );
}

/** What the artifact is: an interactive page or a text document. */
export function ArtifactKindIcon(props: {
  readonly kind: ArtifactKind | undefined;
  readonly className?: string;
}) {
  return props.kind === "markdown" ? (
    <FileTextIcon aria-hidden className={props.className} />
  ) : (
    <ShapesIcon aria-hidden className={props.className} />
  );
}

/** `v7` with what the artifact is: an interactive page or a text document. */
export function ArtifactVersionBadge(props: { readonly artifact: ScopedArtifact }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-border px-1.5 text-xs text-muted-foreground tabular-nums">
      <ArtifactKindIcon kind={props.artifact.kind} className="size-3 opacity-80" />v
      {props.artifact.currentVersion}
    </span>
  );
}

/** Marks an archived artifact where `Show archived` lists it among the others. */
export function ArchivedMark(props: { readonly artifact: ScopedArtifact }) {
  const gt = useGT();
  return props.artifact.archivedAt === null ? null : (
    <span className="shrink-0" data-artifact-archived="">
      {gt({ context: "status of an archived artifact" })`Archived`}
    </span>
  );
}

export function useGuestLabel(status: ArtifactGuestStatus | null): string {
  const gt = useGT();
  const { kind, guestName = null } = status ?? {};
  if (kind === "changed") return gt`${{ guestName: guestName ?? gt`Guest` }} changed this page`;
  return guestName === null ? gt`Guest link active` : gt`Shared with ${{ guestName }}`;
}

/** Marks an artifact a guest can open, or one that waits for the owner's decision. */
export function GuestMark(props: { readonly artifact: ScopedArtifact }) {
  const status = useArtifactGuestStatus(props.artifact);
  const label = useGuestLabel(status);
  return status === null ? null : (
    <span
      className="flex min-w-0 items-center gap-1 text-foreground"
      data-artifact-guest={status.kind}
    >
      <UserIcon aria-hidden className="size-3 shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  );
}

/** An artifact in the narrow list, on the task card's grid. */
export function ArtifactRow(props: {
  readonly artifact: ScopedArtifact;
  readonly project: TasksWebProject | null;
  readonly onOpen: () => void;
}) {
  const m = useMessages();
  const { artifact } = props;
  const { author, createdAt } = artifact.lastChange;
  return (
    <ArtifactContextMenu artifact={artifact}>
      {(renameField) => (
        <div
          className={cn(
            ROW_CLASS,
            ROW_HOVER_CLASS,
            "grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5",
          )}
          data-artifact-row={artifact.id}
          {...(renameField
            ? {}
            : { onClick: props.onOpen, ...composerArtifactDragProps(artifact) })}
        >
          <ProjectTile project={props.project} name={props.project?.name ?? null} />
          <div className="min-w-0 self-center">
            {renameField ?? (
              <button
                type="button"
                className={cn(
                  ROW_TITLE_CLASS,
                  "block cursor-pointer text-left outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring",
                )}
              >
                <span className="line-clamp-2">{artifact.title}</span>
              </button>
            )}
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
              <ArtifactTags tags={artifact.tags} />
              <ArtifactAuthor author={author} environmentId={artifact.environmentId} />
              <span className="shrink-0">{formatRelativeTimeLabel(createdAt, m)}</span>
              <ArchivedMark artifact={artifact} />
              <GuestMark artifact={artifact} />
            </div>
          </div>
          <span className="self-center">
            <ArtifactVersionBadge artifact={artifact} />
          </span>
        </div>
      )}
    </ArtifactContextMenu>
  );
}
