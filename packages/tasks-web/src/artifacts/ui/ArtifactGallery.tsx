import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { previewStreamHostSetupMessage } from "@t3tools/client-runtime/preview/server-browser-stream";
import { T, useMessages } from "gt-react";

import { composerArtifactDragProps } from "../../../../../apps/web/src/components/chat/composerTaskDrag.ts";
import { CommandBlock } from "../../../../../apps/web/src/components/CommandBlock.tsx";
import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { artifactStore, type ScopedArtifact, useArtifactPreviewSetup } from "../artifactData.ts";
import { artifactKey } from "../artifactTabs.ts";
import { ArtifactContextMenu } from "./ArtifactContextMenu.tsx";
import { ArchivedMark, GuestMark } from "./ArtifactRow.tsx";
import { ArtifactThumbnail } from "./ArtifactThumbnail.tsx";

/** A picture of the artifact, its title and its age. Everything else waits in the viewer's menu. */
function ArtifactTile(props: { readonly artifact: ScopedArtifact; readonly onOpen: () => void }) {
  const m = useMessages();
  const { artifact } = props;
  return (
    <ArtifactContextMenu artifact={artifact}>
      {(renameField) => (
        <div
          className="group/tile flex min-w-0 cursor-pointer flex-col"
          {...(renameField
            ? {}
            : { onClick: props.onOpen, ...composerArtifactDragProps(artifact) })}
          data-artifact-tile={artifact.id}
        >
          <span
            aria-hidden
            className="relative block aspect-[3/2] w-full overflow-hidden rounded-2xl bg-foreground/[0.045] transition-colors group-hover/tile:bg-foreground/[0.08] group-has-[button:focus-visible]/tile:ring-2 group-has-[button:focus-visible]/tile:ring-ring dark:bg-foreground/[0.07] dark:group-hover/tile:bg-foreground/[0.11]"
          >
            <span className="absolute inset-x-[9%] top-[11%] bottom-0 overflow-hidden rounded-t-lg bg-background shadow-[0_0_0_1px_rgb(0_0_0/0.05),0_8px_24px_-12px_rgb(0_0_0/0.22)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.07)]">
              <ArtifactThumbnail artifact={artifact} />
            </span>
          </span>
          <span className="mt-2.5 flex w-full">
            {renameField ?? (
              <button
                type="button"
                className="w-full cursor-pointer truncate px-1 text-left text-sm leading-5 font-medium text-foreground outline-none"
              >
                {artifact.title}
              </button>
            )}
          </span>
          <span className="flex min-w-0 gap-1.5 px-1 text-xs leading-4 text-muted-foreground">
            <span className="shrink-0">
              {formatCompactRelativeTime(artifact.lastChange.createdAt, m)}
            </span>
            <ArchivedMark artifact={artifact} />
            <GuestMark artifact={artifact} />
          </span>
        </div>
      )}
    </ArtifactContextMenu>
  );
}

/** Why every picture of a computer is missing, once for all of them, and the command that helps. */
function PreviewSetupNotice({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const m = useMessages();
  const setup = useArtifactPreviewSetup(environmentId);
  if (setup === null) return null;
  return (
    <div role="status" className="mb-6 rounded-xl border border-border p-4 text-sm">
      <p className="font-medium text-foreground">
        <T>Artifact previews need one more step</T>
      </p>
      <p className="mt-1 text-muted-foreground">{previewStreamHostSetupMessage(setup, m)}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <CommandBlock command={setup.command} className="min-w-0 flex-1 basis-64" />
        <Button
          variant="outline"
          size="sm"
          onClick={() => artifactStore.previewSetup.retry(environmentId)}
        >
          <T>Try again</T>
        </Button>
      </div>
    </div>
  );
}

/** As many columns as fit: one or two in the side panel, three or four on the page. */
export function ArtifactGallery(props: {
  readonly artifacts: ReadonlyArray<ScopedArtifact>;
  readonly onOpen: (artifact: ScopedArtifact) => void;
  readonly size: "panel" | "page";
}) {
  const environmentIds = [...new Set(props.artifacts.map(({ environmentId }) => environmentId))];
  return (
    <>
      {environmentIds.map((environmentId) => (
        <PreviewSetupNotice key={environmentId} environmentId={environmentId} />
      ))}
      <div
        className={cn(
          "grid",
          props.size === "panel"
            ? "grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-x-4 gap-y-6"
            : "grid-cols-[repeat(auto-fill,minmax(16.5rem,1fr))] gap-x-6 gap-y-9",
        )}
        data-artifact-gallery=""
      >
        {props.artifacts.map((artifact) => (
          <ArtifactTile
            key={artifactKey(artifact)}
            artifact={artifact}
            onOpen={() => props.onOpen(artifact)}
          />
        ))}
      </div>
    </>
  );
}
