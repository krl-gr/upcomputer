import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type Modifier,
} from "@dnd-kit/core";
import { useGT } from "gt-react";
import { GalleryHorizontalEndIcon } from "lucide-react";

import { cn } from "../../../../apps/web/src/lib/utils.ts";
import {
  SIDEBAR_DIM_TEXT,
  SIDEBAR_SECTION_GAP,
  SIDEBAR_SECTION_HEADER_GAP,
} from "../../../../apps/web/src/sidebarMetrics/sidebarMetrics.ts";
import { SidebarSectionHeader } from "../../../../apps/web/src/sidebarProjects/SidebarSectionHeader.tsx";
import { movedGroupOrder, type TaskStatusGroup } from "@t3tools/tasks-client/taskStatusGroups";

interface GroupDragState {
  readonly keys: readonly string[];
  readonly activeKey: string | null;
  /** A drop ends with a click on the header, which must not toggle the group it moved. */
  readonly dropped: (key: string) => boolean;
  readonly pointerDown: () => void;
  readonly reorderable: boolean;
  readonly move: (key: string, direction: "up" | "down") => void;
}

const GroupDragContext = createContext<GroupDragState>({
  keys: [],
  activeKey: null,
  dropped: () => false,
  pointerDown: () => undefined,
  reorderable: false,
  move: () => undefined,
});

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/** Where the dragged group would land: the gap's index in the group order, and its line on screen. */
interface GroupDrop {
  readonly index: number;
  readonly top: number;
  readonly left: number;
  readonly width: number;
}

/** The list's own scroller: a drop line outside it would draw over the page header. */
function scrollerBounds(node: HTMLElement | null): {
  readonly top: number;
  readonly bottom: number;
} {
  for (let parent = node?.parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY;
    if (overflow === "auto" || overflow === "scroll") {
      const rect = parent.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    }
  }
  return { top: 0, bottom: window.innerHeight };
}

/**
 * The groups of the agents' task list and the drag that reorders them. Only
 * the header moves with the pointer: the group stays in place, dimmed, and a
 * line marks the gap it will land in, so a long group drags as easily as a short one.
 */
export function TaskStatusGroupsProvider(props: {
  readonly groups: readonly TaskStatusGroup<unknown>[];
  /** The shown groups in their new order, and the group that moved. */
  readonly onReorder: (keys: readonly string[], moved: string) => void;
  /** The dragged header's side insets, to match the layout it is lifted from. */
  readonly overlayClassName?: string;
  /** How far the drop line stays in from the group's sides: the cards' own inset from the list. */
  readonly lineInset?: number;
  readonly children: ReactNode;
}) {
  const keys = useMemo(() => props.groups.map((group) => group.key), [props.groups]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [drop, setDrop] = useState<GroupDrop | null>(null);
  const pointerY = useRef(0);
  const lastDragged = useRef<string | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );
  // Groups differ in height: the one under the pointer, or the nearest above or below it.
  const collisionDetection = useMemo<CollisionDetection>(
    () =>
      ({ droppableContainers, droppableRects, pointerCoordinates, collisionRect }) => {
        const y = pointerCoordinates?.y ?? collisionRect.top + collisionRect.height / 2;
        pointerY.current = y;
        let nearest: (typeof droppableContainers)[number] | null = null;
        let nearestDistance = Number.POSITIVE_INFINITY;
        for (const container of droppableContainers) {
          const rect = droppableRects.get(container.id);
          if (!rect) continue;
          const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
          if (distance < nearestDistance) {
            nearest = container;
            nearestDistance = distance;
          }
        }
        return nearest
          ? [{ id: nearest.id, data: { droppableContainer: nearest, value: nearestDistance } }]
          : [];
      },
    [],
  );
  const reorder = (key: string, index: number) => {
    const next = movedGroupOrder(keys, key, index);
    if (next !== keys) props.onReorder(next, key);
  };
  const endDrag = () => {
    setActiveKey(null);
    setDrop(null);
  };
  const state = useMemo<GroupDragState>(
    () => ({
      keys,
      activeKey,
      dropped: (key) => lastDragged.current === key,
      pointerDown: () => {
        lastDragged.current = null;
      },
      reorderable: keys.length > 1,
      move: (key, direction) => {
        const from = keys.indexOf(key);
        const next = movedGroupOrder(keys, key, direction === "up" ? from - 1 : from + 2);
        if (next !== keys) props.onReorder(next, key);
      },
    }),
    [activeKey, keys, props],
  );
  const activeGroup = props.groups.find((group) => group.key === activeKey);
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      modifiers={[verticalOnly]}
      onDragStart={(event) => {
        lastDragged.current = String(event.active.id);
        setActiveKey(String(event.active.id));
      }}
      onDragMove={(event) => {
        const over = event.over;
        const node = event.collisions?.[0]?.data?.droppableContainer?.node?.current ?? null;
        if (!over) {
          setDrop(null);
          return;
        }
        const after = pointerY.current > over.rect.top + over.rect.height / 2;
        const index = keys.indexOf(String(over.id)) + (after ? 1 : 0);
        const from = keys.indexOf(String(event.active.id));
        const top = after ? over.rect.top + over.rect.height : over.rect.top;
        const bounds = scrollerBounds(node);
        // Dropping a group beside itself changes nothing, so no line shows there.
        setDrop(
          index === from || index === from + 1 || top < bounds.top || top > bounds.bottom
            ? null
            : { index, top, left: over.rect.left, width: over.rect.width },
        );
      }}
      onDragEnd={(event) => {
        if (drop) reorder(String(event.active.id), drop.index);
        endDrag();
      }}
      onDragCancel={endDrag}
    >
      <GroupDragContext value={state}>{props.children}</GroupDragContext>
      <DragOverlay dropAnimation={null}>
        {activeGroup ? (
          <div
            className={cn(
              "cursor-grabbing rounded-lg border border-border bg-popover shadow-lg",
              props.overlayClassName,
            )}
            data-task-status-group-overlay=""
          >
            <SidebarSectionHeader
              title={activeGroup.title}
              open={activeGroup.open}
              onToggle={() => undefined}
              action={<GroupCount count={activeGroup.count} />}
            />
          </div>
        ) : null}
      </DragOverlay>
      {/* Above the lifted header, which would otherwise cover the gap it is about to drop into. */}
      {drop ? (
        <div
          aria-hidden
          data-group-drop-line=""
          className="pointer-events-none fixed z-[1000] h-0.5 rounded-full bg-primary"
          style={{
            top: drop.top - 1,
            left: drop.left + (props.lineInset ?? 0),
            width: drop.width - 2 * (props.lineInset ?? 0),
          }}
        />
      ) : null}
    </DndContext>
  );
}

/** The one addition to the sidebar's header: how many rows the group holds, in the title's grey. */
export function GroupCount(props: { readonly count: number }) {
  return (
    <span className={cn("shrink-0 text-sm tabular-nums", SIDEBAR_DIM_TEXT)} data-group-count="">
      {props.count}
    </span>
  );
}

/**
 * The count as a button that opens every task of the group in a tab of its own. At rest it
 * is the count alone; over the header the button grows around it, so the number never moves.
 */
function GroupOpenAll(props: { readonly count: number; readonly onOpenAll: () => void }) {
  const gt = useGT();
  return (
    <button
      type="button"
      data-group-open-all=""
      data-track="tasks.group_open_all"
      aria-label={gt`Open all ${{ count: props.count }} tasks in tabs`}
      className={cn(
        "flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
        SIDEBAR_DIM_TEXT,
      )}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        props.onOpenAll();
      }}
    >
      <span data-group-open-all-label="">
        <span className="flex items-center gap-1.5">
          <GalleryHorizontalEndIcon className="size-3.5 shrink-0" aria-hidden />
          {gt`Open all`}
        </span>
      </span>
      <span className="tabular-nums" data-group-count="">
        {props.count}
      </span>
    </button>
  );
}

function useGroupDrag(key: string) {
  const drag = useContext(GroupDragContext);
  return { ...drag, dragging: drag.activeKey === key };
}

/**
 * A group's header: the sidebar's section header itself, with the count in
 * its action slot. The whole header drags the group; Alt+Arrow moves it too,
 * as it moves a task.
 */
function GroupHeader(props: {
  readonly group: TaskStatusGroup<unknown>;
  readonly onOpenChange: (open: boolean) => void;
  readonly onOpenAll?: (() => void) | undefined;
  readonly className?: string;
}) {
  const { group } = props;
  const drag = useContext(GroupDragContext);
  const { setNodeRef, listeners } = useDraggable({ id: group.key, disabled: !drag.reorderable });
  return (
    <div
      ref={setNodeRef}
      className={props.className}
      data-task-status-group-header={group.key}
      {...listeners}
      onPointerDownCapture={() => {
        drag.pointerDown();
      }}
      onClickCapture={(event) => {
        // A keyboard click (detail 0) never follows a drag.
        if (event.detail > 0 && drag.dropped(group.key)) event.stopPropagation();
      }}
      onKeyDown={(event: ReactKeyboardEvent) => {
        if (!drag.reorderable || !event.altKey) return;
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        drag.move(group.key, event.key === "ArrowUp" ? "up" : "down");
      }}
    >
      <SidebarSectionHeader
        title={group.title}
        open={group.open}
        onToggle={() => props.onOpenChange(!group.open)}
        action={
          props.onOpenAll && group.count > 0 ? (
            <GroupOpenAll count={group.count} onOpenAll={props.onOpenAll} />
          ) : (
            <GroupCount count={group.count} />
          )
        }
      />
    </div>
  );
}

/**
 * The current group's header stays at the top of the list while its tasks
 * scroll under it, on the page's own background.
 */
const STICKY_HEADER_CLASS = "sticky top-0 z-10 bg-background";

/**
 * A group in the card list. Its header lines up with the cards' content on both sides.
 * The rows mount at the group's first open and stay mounted while it is closed, so it
 * opens again without rendering anything: the panel only changes height. Closed, the
 * rows skip layout and paint, and they leave the tab order.
 */
export function TaskStatusCardGroup(props: {
  readonly group: TaskStatusGroup<unknown>;
  readonly onOpenChange: (open: boolean) => void;
  /** In the side panel: opens every task of the group as a tab behind the list. */
  readonly onOpenAll?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  const { group } = props;
  const drag = useGroupDrag(group.key);
  const { setNodeRef } = useDroppable({ id: group.key });
  const [mounted, setMounted] = useState(group.open);
  if (group.open && !mounted) setMounted(true);
  return (
    <div
      ref={setNodeRef}
      className={cn(SIDEBAR_SECTION_GAP, drag.dragging && "opacity-50")}
      data-task-status-group={group.key}
    >
      <GroupHeader
        group={group}
        onOpenChange={props.onOpenChange}
        onOpenAll={props.onOpenAll}
        className={cn("px-3", STICKY_HEADER_CLASS)}
      />
      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-200 ease-drawer motion-reduce:transition-none",
          group.open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
        data-task-status-group-panel=""
        data-open={group.open}
        inert={!group.open}
      >
        {/* Hidden only once the closing motion ends: content-visibility switches discretely. */}
        <div
          className={cn(
            "min-h-0 overflow-clip transition-[content-visibility] transition-discrete duration-200 motion-reduce:transition-none",
            !group.open && "[content-visibility:hidden]",
          )}
        >
          <div className={cn("flex min-w-0 flex-col", SIDEBAR_SECTION_HEADER_GAP)}>
            {mounted ? props.children : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A group in the table: a body of its own, so every group keeps the table's columns. */
export function TaskStatusTableGroup(props: {
  readonly group: TaskStatusGroup<unknown>;
  readonly columnCount: number;
  readonly onOpenChange: (open: boolean) => void;
  readonly children: ReactNode;
}) {
  const { group } = props;
  const drag = useGroupDrag(group.key);
  const { setNodeRef } = useDroppable({ id: group.key });
  return (
    <tbody
      ref={setNodeRef}
      className={cn(drag.dragging && "opacity-50")}
      data-task-status-group={group.key}
    >
      <tr>
        {/* A sticky cell holds to the table, so the next group's header slides over this one. */}
        <td
          colSpan={props.columnCount}
          className={cn("px-0 pb-1", SIDEBAR_SECTION_GAP, STICKY_HEADER_CLASS)}
        >
          <GroupHeader group={group} onOpenChange={props.onOpenChange} className="-ms-0.5 -me-2" />
        </td>
      </tr>
      {group.open ? props.children : null}
    </tbody>
  );
}

/** The end of a group with more tasks than it shows: "Show more" and how many are left. */
export function TaskGroupShowMore(props: {
  readonly row: boolean;
  readonly columnCount: number;
  readonly hidden: number;
  readonly onShowMore: () => void;
}) {
  const gt = useGT();
  const button = (
    <button
      type="button"
      data-task-group-show-more=""
      className="flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/70"
      onClick={props.onShowMore}
    >
      {gt`Show more`}
      <span className={cn("tabular-nums", SIDEBAR_DIM_TEXT)}>{props.hidden}</span>
    </button>
  );
  return props.row ? (
    <tr>
      <td colSpan={props.columnCount} className="py-1">
        {button}
      </td>
    </tr>
  ) : (
    <div className="flex px-2">{button}</div>
  );
}
