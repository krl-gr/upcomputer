import type { SidebarRowLayout, SidebarRowToken } from "@t3tools/client-runtime/thread-row-layout";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { assistantCitationsToPlainText } from "@t3tools/shared/assistantCitations";
import { artifactLinksToPlainText } from "@t3tools/tasks-contracts/v1";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { n as gtN, part, plural, useGT } from "gt-react";
import { EllipsisIcon } from "lucide-react";
import {
  memo,
  useEffect,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

import { resolveSidebarRowAccessibility, setFileDragActive } from "../components/Sidebar.logic";
import { makeWorkspaceFileDropHandlers } from "../components/chat/workspaceFileDrop";
import type { ComposerThreadDraftState, DraftId, DraftSessionState } from "../composerDraftStore";
import { contextMenuSourceOf } from "../contextMenuSource";
import { cn } from "../lib/utils";
import { sidebarRowItemFlexClassName } from "../components/sidebar/sidebarRowLayout";
import { SIDEBAR_LIST_ROW_SPACING } from "../sidebarMetrics/sidebarMetrics";
import { textDirection } from "../textDirection";
import { COMPACT_DEFAULT_LAYOUT, compactRowShape, isMultilineCompactRow } from "./compactRowLayout";
import { CompactRowBody, compactRowSurfaceClassName } from "./SidebarCompactRowItems";
import {
  SIDEBAR_LIST_ROW,
  SIDEBAR_LIST_ROW_ACTIVE,
  SIDEBAR_LIST_ROW_REST,
  SidebarListRowEnd,
  sidebarListRowActionClassName,
  sidebarListRowFadingLabelClassName,
  sidebarListRowTitleClassName,
} from "./sidebarListRow";
import { CompactRelativeTime } from "./SidebarCompactThreadRow";
import { SidebarThreadProjectIcons } from "./SidebarThreadProjectIcons";
import { DRAFT_STATUS_LABEL, ThreadStatusLabel } from "./ThreadStatusLabel";

const NO_LINKED_PROJECTS: ReadonlyArray<never> = [];
const MENU_CLOSING_KEYS = new Set(["Escape", "Enter", " ", "Tab"]);

/**
 * The draft's first line, else the label of the terminal that keeps an empty draft listed,
 * else its attachment count.
 */
function draftPreview(
  composer: ComposerThreadDraftState | null,
  terminalLabel: string | null,
  gt: ReturnType<typeof useGT>,
): string {
  if (composer === null) return terminalLabel ?? "";
  const prompt =
    assistantCitationsToPlainText(
      replaceComposerContextReferences(
        artifactLinksToPlainText(composer.prompt),
        (occurrence) => occurrence.label,
      ),
    )
      .trim()
      .split("\n", 1)[0] ?? "";
  if (prompt.length > 0) return prompt;
  // images mirrors persistedAttachments once rehydration finishes, hence max not sum.
  const count =
    Math.max(composer.images.length, composer.persistedAttachments.length) +
    composer.files.length +
    composer.terminalContexts.length +
    composer.previewAnnotations.length +
    composer.reviewComments.length;
  if (count === 0 && terminalLabel !== null) return terminalLabel;
  return gt`${plural({ count }, { one: part`${gtN} attachment`, other: part`${gtN} attachments` })}`;
}

// A draft has no checkout, links, terminals or provider yet, so those items show nothing.
const DRAFT_ITEMS = new Set<SidebarRowToken["id"]>([
  "projectIcon",
  "projectName",
  "title",
  "time",
  "spacer",
]);

/**
 * A new chat's unsent draft as a compact thread row, laid out like the thread rows: project
 * icons, a quiet "Draft" label, the draft's text and when it was started. The "…" button and
 * right-click open the draft's menu, which discards it.
 */
export const SidebarCompactDraftRow = memo(function SidebarCompactDraftRow(props: {
  readonly draftId: DraftId;
  readonly session: DraftSessionState;
  readonly composer: ComposerThreadDraftState | null;
  /** The draft's terminal, which lists the draft while it runs (upstream's script-only drafts). */
  readonly terminalLabel: string | null;
  readonly project: EnvironmentProject | null;
  readonly projectDisplayName: string | null;
  readonly isActive: boolean;
  readonly onNavigate: (draftId: DraftId) => void;
  readonly onContextMenu: (
    draftId: DraftId,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  /** Files dropped on the row attach to the draft, as on upstream's draft card. */
  readonly onFileDrop: (draftId: DraftId, files: File[]) => void;
  /** Settings › Sidebar thread rows; our compact layout when left out. */
  readonly layout?: SidebarRowLayout | undefined;
}) {
  const { draftId, onContextMenu, onFileDrop, onNavigate } = props;
  const gt = useGT();
  const preview = draftPreview(props.composer, props.terminalLabel, gt);
  const accessibility = resolveSidebarRowAccessibility({
    title: preview,
    statusLabel: gt`Unsent draft`,
    projectDisplayName: props.projectDisplayName,
    isActive: props.isActive,
  });

  // The draft menu reports no close, as upstream's thread menu.
  const [menuOpen, setMenuOpen] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for the native menu's dismissal, which React does not see
  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    const closeOnKey = (event: KeyboardEvent) => {
      if (MENU_CLOSING_KEYS.has(event.key)) close();
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", closeOnKey, true);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", closeOnKey, true);
    };
  }, [menuOpen]);
  const openMenu = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setMenuOpen(true);
    onContextMenu(draftId, { x: rect.left, y: rect.bottom + 4 }, contextMenuSourceOf(event));
  };
  const handleKeyDown = (event: ReactKeyboardEvent) => {
    if ((event.target as HTMLElement).closest("button")) return;
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      onContextMenu(draftId, { x: rect.left, y: rect.bottom }, "keyboard");
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onNavigate(draftId);
    }
  };

  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const shape = compactRowShape({
    layout: props.layout ?? COMPACT_DEFAULT_LAYOUT,
    variant: "slim",
    hasContent: (token) =>
      DRAFT_ITEMS.has(token.id) &&
      (token.id !== "projectName" || props.projectDisplayName !== null),
  });
  const multiline = isMultilineCompactRow(shape);
  const time = (className: string) => (
    <span data-fading-label className={className}>
      <CompactRelativeTime timestamp={props.session.createdAt} />
    </span>
  );
  const item = (token: SidebarRowToken) => {
    switch (token.id) {
      case "projectIcon":
        return (
          <SidebarThreadProjectIcons
            thread={{
              environmentId: props.session.environmentId,
              linkedProjectIds: NO_LINKED_PROJECTS,
            }}
            project={props.project}
          />
        );
      case "projectName":
        return props.projectDisplayName === null ? null : (
          <span
            className={cn(
              "truncate text-secondary-label text-xs",
              sidebarRowItemFlexClassName(token, shape.titleStretches),
            )}
            dir={textDirection(props.projectDisplayName)}
          >
            {props.projectDisplayName}
          </span>
        );
      case "time":
        return (
          <span className="inline-flex shrink-0 items-center tabular-nums text-secondary-label">
            {time("")}
          </span>
        );
      case "spacer":
        return <span className={sidebarRowItemFlexClassName(token, shape.titleStretches)} />;
      default:
        return null;
    }
  };

  const fileDropHandlers = makeWorkspaceFileDropHandlers({
    setDragActive: (active) => setFileDragActive(setIsFileDragOver, active),
    addFiles: (files) => onFileDrop(draftId, files),
    addFolders: () => {},
  });

  return (
    <li className={cn("list-none", SIDEBAR_LIST_ROW_SPACING)}>
      <div
        role="button"
        tabIndex={0}
        data-sidebar-row={`draft:${draftId}`}
        aria-label={accessibility.label}
        aria-current={accessibility.current}
        data-testid="sidebar-draft-row"
        className={cn(
          SIDEBAR_LIST_ROW,
          props.isActive
            ? SIDEBAR_LIST_ROW_ACTIVE
            : menuOpen || isFileDragOver
              ? "bg-sidebar-row-hover text-sidebar-foreground"
              : SIDEBAR_LIST_ROW_REST,
          isFileDragOver && "ring-1 ring-inset ring-primary/70",
          compactRowSurfaceClassName(multiline),
        )}
        {...fileDropHandlers}
        onClick={() => onNavigate(draftId)}
        onContextMenu={(event) => {
          event.preventDefault();
          onContextMenu(
            draftId,
            { x: event.clientX, y: event.clientY },
            contextMenuSourceOf(event),
          );
        }}
        onKeyDown={handleKeyDown}
      >
        <CompactRowBody
          shape={shape}
          multiline={multiline}
          item={item}
          title={
            <>
              <ThreadStatusLabel status={DRAFT_STATUS_LABEL} />
              <span
                aria-hidden
                className={sidebarListRowTitleClassName(props.isActive, {
                  stretches: shape.titleStretches,
                  wraps: shape.titleWraps,
                })}
              >
                {preview}
              </span>
            </>
          }
          end={
            <SidebarListRowEnd
              pinned={menuOpen}
              action={
                <button
                  type="button"
                  aria-label={gt`Draft actions for ${{ draft: preview }}`}
                  className={sidebarListRowActionClassName(menuOpen)}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={openMenu}
                >
                  <EllipsisIcon />
                </button>
              }
            >
              {shape.timeAtEnd ? time(sidebarListRowFadingLabelClassName(menuOpen)) : null}
            </SidebarListRowEnd>
          }
        />
      </div>
    </li>
  );
});
