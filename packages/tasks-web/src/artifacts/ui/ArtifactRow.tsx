import { FileTextIcon, ShapesIcon } from "lucide-react";
import { useMessages } from "gt-react";

import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "../../../../../apps/web/src/components/ui/tooltip.tsx";
import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { formatRelativeTimeLabel } from "../../../../../apps/web/src/timestampFormat.ts";
import { ROW_CLASS, ROW_HOVER_CLASS, ROW_TITLE_CLASS } from "../../planner/ui/rowShell.ts";
import { ProjectTile } from "../../ui/AgentTaskCard.tsx";
import type { TasksWebProject } from "../../ui/shared.ts";
import { type Artifact, type ArtifactKind, currentVersion } from "../model.ts";
import { ArtifactAuthor, ArtifactUpdating } from "./ArtifactAuthor.tsx";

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
export function ArtifactVersionBadge(props: { readonly artifact: Artifact }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-border px-1.5 text-xs text-muted-foreground tabular-nums">
      <ArtifactKindIcon kind={props.artifact.kind} className="size-3 opacity-80" />v
      {currentVersion(props.artifact).number}
    </span>
  );
}

/** An artifact in the narrow list, on the task card's grid. */
export function ArtifactRow(props: {
  readonly artifact: Artifact;
  readonly project: TasksWebProject | null;
  readonly onOpen: () => void;
}) {
  const m = useMessages();
  const { artifact } = props;
  const latest = currentVersion(artifact);
  return (
    <div
      className={cn(
        ROW_CLASS,
        ROW_HOVER_CLASS,
        "grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5",
      )}
      data-artifact-row={artifact.id}
      onClick={props.onOpen}
    >
      <ProjectTile project={props.project} name={artifact.projectName} />
      <div className="min-w-0 self-center">
        <button
          type="button"
          className={cn(
            ROW_TITLE_CLASS,
            "block cursor-pointer text-left outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring",
          )}
        >
          <span className="line-clamp-2">{artifact.title}</span>
        </button>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
          {artifact.updating ? (
            <ArtifactUpdating name={artifact.updating.name} next={latest.number + 1} />
          ) : (
            <>
              <ArtifactTags tags={artifact.tags} />
              <ArtifactAuthor author={latest.author} />
              <span className="shrink-0">
                {formatRelativeTimeLabel(latest.createdAt, undefined, m)}
              </span>
            </>
          )}
        </div>
      </div>
      <span className="self-center">
        <ArtifactVersionBadge artifact={artifact} />
      </span>
    </div>
  );
}
