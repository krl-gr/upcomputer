import type { ComponentProps, ReactNode } from "react";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Columns2Icon,
  EllipsisIcon,
  EyeIcon,
  HistoryIcon,
  LinkIcon,
  MessageSquareIcon,
  MousePointerClickIcon,
  RotateCcwIcon,
} from "lucide-react";
import { useGT, useMessages } from "gt-react";

import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "../../../../../apps/web/src/components/ui/popover.tsx";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "../../../../../apps/web/src/components/ui/toggle-group.tsx";
import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { formatRelativeTimeLabel } from "../../../../../apps/web/src/timestampFormat.ts";
import { ProjectTile } from "../../ui/AgentTaskCard.tsx";
import { type Artifact, type ArtifactVersion, currentVersion } from "../model.ts";
import { ArtifactAuthor, ArtifactUpdating } from "./ArtifactAuthor.tsx";
import { ArtifactTags } from "./ArtifactRow.tsx";
import { useArtifactProject } from "./useArtifactList.ts";
import { type VersionActions, VersionList } from "./VersionHistory.tsx";

export type ArtifactView = "preview" | "data";

/** Which page of the menu is open; null while it is closed. */
export type ArtifactMenuPage = "menu" | "versions" | null;

function Row({
  icon,
  children,
  className,
  ...props
}: ComponentProps<"button"> & { readonly icon: ReactNode }) {
  return (
    <button
      type="button"
      className={cn(
        "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-sm px-2 text-left text-sm text-foreground outline-none hover:bg-accent focus-visible:bg-accent [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground [&>svg]:opacity-80",
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}

const Separator = () => <div role="separator" className="mx-2 my-1 h-px bg-border" />;

/** Everything about the artifact on screen, behind the viewer's one floating button. */
export function ArtifactMenu(
  props: VersionActions & {
    readonly artifact: Artifact;
    readonly version: ArtifactVersion;
    readonly page: ArtifactMenuPage;
    readonly onPageChange: (page: ArtifactMenuPage) => void;
    readonly view: ArtifactView;
    readonly onViewChange: (view: ArtifactView) => void;
    /** Missing where notes have nowhere to go: a text document, or a page with no chat beside it. */
    readonly onAnnotate?: (() => void) | undefined;
    readonly onCopyLink: () => void;
    readonly onOpenChat: () => void;
    readonly onArchive: () => void;
    /** Option D2 B only: opens the history drawer in place of the list in this menu. */
    readonly onOpenDrawer?: (() => void) | undefined;
  },
) {
  const gt = useGT();
  const m = useMessages();
  const { artifact, version, page } = props;
  const latest = currentVersion(artifact).number;
  const old = version.number !== latest;
  const project = useArtifactProject(artifact.projectName);
  const close =
    <Args extends ReadonlyArray<unknown>>(run: (...args: Args) => void) =>
    (...args: Args) => {
      props.onPageChange(null);
      run(...args);
    };

  const menu = (
    <>
      <div className="flex items-start gap-2.5 px-3 pt-3 pb-2.5" data-artifact-meta="">
        {/* The tile centres itself in a card's grid, here it belongs to the first line. */}
        <span className="shrink-0 self-start">
          <ProjectTile project={project} name={artifact.projectName} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-sm leading-5 font-medium text-foreground">
            {artifact.title}
          </h2>
          <p className="truncate text-xs leading-4 text-muted-foreground">{artifact.projectName}</p>
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 text-xs leading-4 text-muted-foreground">
            <ArtifactTags tags={artifact.tags} />
            {artifact.updating && !old ? (
              <ArtifactUpdating name={artifact.updating.name} next={latest + 1} />
            ) : (
              <span className="flex min-w-0 items-center gap-1.5">
                <ArtifactAuthor author={version.author} />
                <span className="shrink-0">
                  {formatRelativeTimeLabel(version.createdAt, undefined, m)}
                </span>
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="border-t border-border/60 p-1">
        <Row
          icon={<HistoryIcon />}
          onClick={() => {
            if (props.onOpenDrawer) close(props.onOpenDrawer)();
            else props.onPageChange("versions");
          }}
          data-artifact-versions-row=""
        >
          <span className="flex-1">{gt`Versions`}</span>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
            v{version.number}
            {old ? null : <span>{gt`Latest`}</span>}
          </span>
          <ChevronRightIcon className="-ms-1" />
        </Row>
        {old ? (
          <>
            <Row
              icon={<Columns2Icon />}
              onClick={() => close(props.onCompare)(version.number, latest)}
            >{gt`Compare with v${{ latest }}`}</Row>
            <Row
              icon={<RotateCcwIcon />}
              onClick={() => close(props.onRestore)(version.number)}
            >{gt`Restore v${{ version: version.number }}`}</Row>
          </>
        ) : null}
        {version.data === undefined ? null : (
          <div className="flex min-h-8 items-center gap-2 ps-2 pe-1 text-sm text-foreground">
            <EyeIcon aria-hidden className="size-4 shrink-0 text-muted-foreground opacity-80" />
            <span className="flex-1">{gt`View`}</span>
            <ToggleGroup
              aria-label={gt`Show the page or its data`}
              value={[props.view]}
              onValueChange={(value) => {
                const next = value[0];
                if (next === "preview" || next === "data") close(props.onViewChange)(next);
              }}
            >
              <ToggleGroupItem value="preview">{gt`Preview`}</ToggleGroupItem>
              <ToggleGroupItem value="data">{gt`Data`}</ToggleGroupItem>
            </ToggleGroup>
          </div>
        )}
        <Separator />
        {props.onAnnotate ? (
          <Row
            icon={<MousePointerClickIcon />}
            onClick={close(props.onAnnotate)}
          >{gt`Annotate`}</Row>
        ) : null}
        <Row icon={<LinkIcon />} onClick={close(props.onCopyLink)}>
          {old ? gt`Copy link to v${{ version: version.number }}` : gt`Copy link`}
        </Row>
        <Row
          icon={<MessageSquareIcon />}
          onClick={close(props.onOpenChat)}
        >{gt`Open source chat`}</Row>
        <Separator />
        <Row
          icon={artifact.archivedAt === null ? <ArchiveIcon /> : <ArchiveRestoreIcon />}
          onClick={close(props.onArchive)}
        >
          {artifact.archivedAt === null ? gt`Archive` : gt`Unarchive`}
        </Row>
      </div>
    </>
  );

  const versions = (
    <>
      <div className="flex h-10 items-center gap-1 border-b border-border/60 px-1.5">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={gt`Back to the menu`}
          onClick={() => props.onPageChange("menu")}
        >
          <ChevronLeftIcon />
        </Button>
        <span className="flex-1 text-sm font-medium text-foreground">{gt`Versions`}</span>
        {latest > 1 ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => close(props.onCompare)(old ? version.number : latest - 1, latest)}
          >
            <Columns2Icon />
            {gt`Compare`}
          </Button>
        ) : null}
      </div>
      <div className="max-h-96 overflow-y-auto p-1">
        <VersionList
          artifact={artifact}
          shown={version.number}
          onShow={close(props.onShow)}
          onCompare={close(props.onCompare)}
          onRestore={close(props.onRestore)}
        />
      </div>
    </>
  );

  return (
    <Popover open={page !== null} onOpenChange={(open) => props.onPageChange(open ? "menu" : null)}>
      <PopoverTrigger
        render={
          <Button
            variant="floating"
            size="icon-floating"
            aria-label={gt`Artifact menu`}
            data-artifact-menu=""
          />
        }
      >
        <EllipsisIcon />
      </PopoverTrigger>
      <PopoverPopup side="top" align="end" sideOffset={8} padding="none" className="w-80">
        {page === "versions" ? versions : menu}
      </PopoverPopup>
    </Popover>
  );
}
