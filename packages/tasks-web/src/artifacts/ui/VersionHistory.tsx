import { CheckIcon, RotateCcwIcon } from "lucide-react";
import { useGT, useMessages } from "gt-react";
import type { ArtifactVersionInfo } from "@t3tools/tasks-contracts/v1";

import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import { SharedTooltipTrigger } from "../../../../../apps/web/src/components/ui/shared-tooltip.tsx";
import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { formatRelativeTimeLabel } from "../../../../../apps/web/src/timestampFormat.ts";
import {
  artifactStore,
  type ScopedArtifact,
  useArtifactHistory,
  useLastValue,
} from "../artifactData.ts";
import { ArtifactAuthor } from "./ArtifactAuthor.tsx";

export interface VersionActions {
  readonly onShow: (version: number) => void;
  readonly onRestore: (version: number) => void;
}

/** Newest first. A row shows its version; Restore appears in place of its author. */
export function VersionList(
  props: VersionActions & { readonly artifact: ScopedArtifact; readonly shown: number },
) {
  const gt = useGT();
  const { artifact } = props;
  const key = {
    environmentId: artifact.environmentId,
    id: artifact.id,
    version: artifact.currentVersion,
  };
  const loaded = useArtifactHistory(key);
  const versions = useLastValue(loaded?.value);
  if (versions === undefined) {
    return loaded?.failed ? (
      <div className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm text-muted-foreground">
        {gt`Versions didn't load`}
        <Button variant="outline" size="xs" onClick={() => artifactStore.histories.retry(key)}>
          {gt`Retry`}
        </Button>
      </div>
    ) : null;
  }
  return (
    <ol className="flex flex-col gap-0.5">
      {versions.map((version) => (
        <VersionRow
          key={version.version}
          artifact={artifact}
          version={version}
          active={version.version === props.shown}
          onShow={props.onShow}
          onRestore={props.onRestore}
        />
      ))}
    </ol>
  );
}

function VersionRow(
  props: VersionActions & {
    readonly artifact: ScopedArtifact;
    readonly version: ArtifactVersionInfo;
    readonly active: boolean;
  },
) {
  const gt = useGT();
  const m = useMessages();
  const { artifact, version } = props;
  const isLatest = version.version === artifact.currentVersion;
  return (
    <li
      className={cn(
        "group/version relative rounded-md px-2 py-1.5 hover:bg-accent",
        props.active && "bg-accent",
      )}
      data-artifact-version={version.version}
    >
      <button
        type="button"
        className="block w-full cursor-pointer text-left outline-none before:absolute before:inset-0 before:rounded-md focus-visible:before:ring-2 focus-visible:before:ring-ring"
        aria-current={props.active}
        onClick={() => props.onShow(version.version)}
      >
        <span className="flex h-5 items-center gap-1.5 text-sm">
          <span className="font-medium text-foreground tabular-nums">v{version.version}</span>
          {isLatest ? <span className="text-xs text-muted-foreground">{gt`Latest`}</span> : null}
          {props.active ? <CheckIcon aria-hidden className="size-3.5 text-foreground" /> : null}
          <span
            className={cn(
              "ms-auto flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground",
              !isLatest &&
                "group-focus-within/version:invisible group-hover/version:invisible pointer-coarse:pe-8 pointer-coarse:visible!",
            )}
          >
            <ArtifactAuthor
              author={version.author}
              environmentId={artifact.environmentId}
              size={12}
            />
            <span className="shrink-0">
              {formatRelativeTimeLabel(version.createdAt, undefined, m)}
            </span>
          </span>
        </span>
        <span className="mt-0.5 line-clamp-2 text-xs leading-4 text-muted-foreground group-hover/version:text-foreground">
          {version.summary}
        </span>
      </button>
      {isLatest ? null : (
        <span className="absolute top-1 right-1 z-1 hidden group-focus-within/version:flex group-hover/version:flex pointer-coarse:flex">
          <SharedTooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={gt`Restore v${{ version: version.version }}`}
                onClick={() => props.onRestore(version.version)}
              />
            }
            label={gt`Restore as v${{ next: artifact.currentVersion + 1 }}`}
          >
            <RotateCcwIcon />
          </SharedTooltipTrigger>
        </span>
      )}
    </li>
  );
}
