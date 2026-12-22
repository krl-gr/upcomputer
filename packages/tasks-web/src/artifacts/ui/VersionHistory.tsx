import { CheckIcon, ChevronDownIcon, Columns2Icon, RotateCcwIcon } from "lucide-react";
import { useGT, useMessages } from "gt-react";

import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "../../../../../apps/web/src/components/ui/popover.tsx";
import { SharedTooltipTrigger } from "../../../../../apps/web/src/components/ui/shared-tooltip.tsx";
import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { formatRelativeTimeLabel } from "../../../../../apps/web/src/timestampFormat.ts";
import { type Artifact, type ArtifactVersion, currentVersion } from "../model.ts";
import { ArtifactAuthor } from "./ArtifactAuthor.tsx";

export interface VersionActions {
  readonly onShow: (version: number) => void;
  readonly onCompare: (from: number, to: number) => void;
  readonly onRestore: (version: number) => void;
}

/** Newest first. A row shows its version; Compare and Restore appear in place of its author. */
export function VersionList(
  props: VersionActions & { readonly artifact: Artifact; readonly shown: number },
) {
  const latest = currentVersion(props.artifact).number;
  return (
    <ol className="flex flex-col gap-0.5">
      {props.artifact.versions.toReversed().map((version) => (
        <VersionRow
          key={version.number}
          version={version}
          latest={latest}
          active={version.number === props.shown}
          onShow={props.onShow}
          onCompare={props.onCompare}
          onRestore={props.onRestore}
        />
      ))}
    </ol>
  );
}

function VersionRow(
  props: VersionActions & {
    readonly version: ArtifactVersion;
    readonly latest: number;
    readonly active: boolean;
  },
) {
  const gt = useGT();
  const m = useMessages();
  const { version, latest } = props;
  const isLatest = version.number === latest;
  // The latest compares with the one before it, any other with the latest.
  const pair = isLatest ? [latest - 1, latest] : [version.number, latest];
  return (
    <li
      className={cn(
        "group/version relative rounded-md px-2 py-1.5 hover:bg-accent",
        props.active && "bg-accent",
      )}
      data-artifact-version={version.number}
    >
      <button
        type="button"
        className="block w-full cursor-pointer text-left outline-none before:absolute before:inset-0 before:rounded-md focus-visible:before:ring-2 focus-visible:before:ring-ring"
        aria-current={props.active}
        onClick={() => props.onShow(version.number)}
      >
        <span className="flex h-5 items-center gap-1.5 text-sm">
          <span className="font-medium text-foreground tabular-nums">v{version.number}</span>
          {isLatest ? <span className="text-xs text-muted-foreground">{gt`Latest`}</span> : null}
          {props.active ? <CheckIcon aria-hidden className="size-3.5 text-foreground" /> : null}
          <span className="ms-auto flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground group-focus-within/version:invisible group-hover/version:invisible">
            <ArtifactAuthor author={version.author} size={12} />
            <span className="shrink-0">
              {formatRelativeTimeLabel(version.createdAt, undefined, m)}
            </span>
          </span>
        </span>
        <span className="mt-0.5 line-clamp-2 text-xs leading-4 text-muted-foreground group-hover/version:text-foreground">
          {version.summary}
        </span>
      </button>
      <span className="absolute top-1 right-1 z-1 hidden gap-0.5 group-focus-within/version:flex group-hover/version:flex">
        {pair[0]! > 0 && latest > 1 ? (
          <SharedTooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={gt`Compare v${{ from: pair[0]! }} with v${{ to: pair[1]! }}`}
                onClick={() => props.onCompare(pair[0]!, pair[1]!)}
              />
            }
            label={gt`Compare v${{ from: pair[0]! }} with v${{ to: pair[1]! }}`}
          >
            <Columns2Icon />
          </SharedTooltipTrigger>
        ) : null}
        {isLatest ? null : (
          <SharedTooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={gt`Restore v${{ version: version.number }}`}
                onClick={() => props.onRestore(version.number)}
              />
            }
            label={gt`Restore as v${{ next: latest + 1 }}`}
          >
            <RotateCcwIcon />
          </SharedTooltipTrigger>
        )}
      </span>
    </li>
  );
}

/** `v7 ▾` after the title, with the whole history behind it. */
export function VersionMenu(
  props: VersionActions & {
    readonly artifact: Artifact;
    readonly shown: number;
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
  },
) {
  const gt = useGT();
  const latest = currentVersion(props.artifact).number;
  const close =
    <Args extends ReadonlyArray<unknown>>(run: (...args: Args) => void) =>
    (...args: Args) => {
      props.onOpenChange(false);
      run(...args);
    };
  return (
    <Popover open={props.open} onOpenChange={props.onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            aria-label={gt`Version ${{ version: props.shown }}, show history`}
            data-artifact-version-menu=""
          />
        }
      >
        <span className="tabular-nums">v{props.shown}</span>
        <ChevronDownIcon />
      </PopoverTrigger>
      <PopoverPopup align="start" padding="none" className="w-80">
        <div className="flex h-9 items-center justify-between border-b border-border/60 ps-3 pe-1.5">
          <span className="text-xs font-medium text-muted-foreground">{gt`Versions`}</span>
          {latest > 1 ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={() =>
                close(props.onCompare)(props.shown === latest ? latest - 1 : props.shown, latest)
              }
            >
              <Columns2Icon />
              {gt`Compare`}
            </Button>
          ) : null}
        </div>
        <div className="max-h-96 overflow-y-auto p-1">
          <VersionList
            artifact={props.artifact}
            shown={props.shown}
            onShow={close(props.onShow)}
            onCompare={close(props.onCompare)}
            onRestore={close(props.onRestore)}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}
