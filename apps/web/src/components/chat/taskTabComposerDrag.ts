import { type CollisionDetection, useDndContext, useDndMonitor } from "@dnd-kit/core";
import { getEventCoordinates } from "@dnd-kit/utilities";
import { artifactOfTabSurface } from "@t3tools/tasks-web/artifactTabs";
import { taskOfTabSurface } from "@t3tools/tasks-web/openTask";
import { useEffect, useEffectEvent, useRef } from "react";

import type { RightPanelSurface } from "~/rightPanelStore";
import {
  buildComposerArtifactDragData,
  buildComposerTaskDragData,
  type ComposerDragItem,
  dropComposerTask,
  endComposerTaskDrag,
  isOverComposerTaskDropTarget,
  moveComposerTaskDrag,
} from "./composerTaskDrag";

type Point = { x: number; y: number };

interface TabDrag {
  readonly items: readonly ComposerDragItem[];
  point: Point | null;
  stop: () => void;
}

/** A tab let go over the composer keeps its place in the row. */
export function outsideComposer(detection: CollisionDetection): CollisionDetection {
  return (args) =>
    args.pointerCoordinates !== null && isOverComposerTaskDropTarget(args.pointerCoordinates)
      ? []
      : detection(args);
}

function tabDragItem(surface: RightPanelSurface): ComposerDragItem | null {
  if (surface.kind !== "feature") return null;
  const task = taskOfTabSurface(surface.featureSurfaceId);
  if (task) return buildComposerTaskDragData(task);
  const artifact = artifactOfTabSurface(surface.featureSurfaceId);
  return artifact && buildComposerArtifactDragData(artifact);
}

// The tab row clips and holds its tabs to the row, so a copy of the tab follows the pointer out.
function tabGhost(node: HTMLElement): HTMLElement {
  const rect = node.getBoundingClientRect();
  const ghost = node.cloneNode(true) as HTMLElement;
  const tabColor = getComputedStyle(node).backgroundColor;
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: "0",
    zIndex: "100",
    pointerEvents: "none",
    transition: "none",
    // Tab colors are see-through, and the copy moves over the chat's text.
    background: `linear-gradient(${tabColor}, ${tabColor}) var(--background)`,
  });
  document.body.append(ghost);
  return ghost;
}

// A framed page keeps the pointer's moves and release from the app, and the way from a tab to the
// composer crosses the open one. A style rule also covers a frame that mounts mid-drag.
function letPointerPassFrames(): () => void {
  const style = document.createElement("style");
  style.textContent = "iframe, webview { pointer-events: none !important; }";
  document.head.append(style);
  return () => style.remove();
}

/**
 * Lets the tabs of tasks and artifacts be dragged out of the tab row into the chat's composer.
 * Render it inside the tab row's `DndContext`.
 */
export function TaskTabComposerDrag(props: {
  surfaces: readonly RightPanelSurface[];
  selectedIds: readonly string[];
}) {
  const { draggableNodes } = useDndContext();
  const drag = useRef<TabDrag | null>(null);
  const finish = (drop: boolean) => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    current.stop();
    if (drop && current.point) dropComposerTask(current.point, current.items);
    else endComposerTaskDrag();
  };
  useDndMonitor({
    onDragStart: ({ active, activatorEvent }) => {
      finish(false);
      const activeId = String(active.id);
      const moving = props.selectedIds.includes(activeId) ? props.selectedIds : [activeId];
      const items = props.surfaces.flatMap((surface) =>
        moving.includes(surface.id) ? (tabDragItem(surface) ?? []) : [],
      );
      const node = draggableNodes.get(active.id)?.node.current;
      const start = activatorEvent ? getEventCoordinates(activatorEvent) : null;
      if (items.length === 0 || !node || !start) return;
      // The composer is looked up in the main window, so a pop-out's tab would quote into its chat.
      if (node.ownerDocument !== document) return;
      const rect = node.getBoundingClientRect();
      const current: TabDrag = { items, point: null, stop: () => {} };
      let ghost: HTMLElement | null = null;
      const restoreFrames = letPointerPassFrames();
      const onMove = (event: PointerEvent) => {
        if (event.buttons === 0) return finish(false);
        const point = { x: event.clientX, y: event.clientY };
        current.point = point;
        moveComposerTaskDrag(point);
        const outside = point.y < rect.top || point.y > rect.bottom;
        if (outside && !ghost) ghost = tabGhost(node);
        if (!ghost) return;
        ghost.style.visibility = outside ? "" : "hidden";
        ghost.style.transform = `translate(${rect.left + point.x - start.x}px, ${rect.top + point.y - start.y}px)`;
      };
      // dnd-kit reports no end when the release comes before React has rendered the drag's start.
      // Its own listeners run first, so a drag it does end has already dropped by now.
      const onRelease = () => finish(false);
      current.stop = () => {
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerup", onRelease);
        document.removeEventListener("pointercancel", onRelease);
        restoreFrames();
        ghost?.remove();
      };
      document.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("pointerup", onRelease);
      document.addEventListener("pointercancel", onRelease);
      drag.current = current;
    },
    onDragEnd: () => finish(true),
    onDragCancel: () => finish(false),
  });
  const cancelOnUnmount = useEffectEvent(() => finish(false));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a row that unmounts mid-drag still removes its pointer listener and the tab's copy
  useEffect(() => () => cancelOnUnmount(), []);
  return null;
}
