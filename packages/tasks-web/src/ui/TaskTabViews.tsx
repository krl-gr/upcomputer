import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ListIcon,
  XIcon,
} from "lucide-react";
import { useGT } from "gt-react";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { statusGroupKey, type TaskStatusGroup } from "@t3tools/tasks-client/taskStatusGroups";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../../../../apps/web/src/components/ui/alert-dialog.tsx";
import { Button } from "../../../../apps/web/src/components/ui/button.tsx";
import { Kbd } from "../../../../apps/web/src/components/ui/kbd.tsx";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "../../../../apps/web/src/components/ui/popover.tsx";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../../apps/web/src/components/ui/select.tsx";
import { SharedTooltipTrigger } from "../../../../apps/web/src/components/ui/shared-tooltip.tsx";
import { Switch } from "../../../../apps/web/src/components/ui/switch.tsx";
import { toastManager } from "../../../../apps/web/src/components/ui/toast.tsx";
import { cn } from "../../../../apps/web/src/lib/utils.ts";
import { useRightPanelStore } from "../../../../apps/web/src/rightPanelStore.ts";
import { taskKey } from "./shared.ts";
import {
  closeTaskTabs,
  isTaskTabFinished,
  markTaskTabSeen,
  nextWaitingTaskTab,
  OPEN_ALL_CONFIRM_ABOVE,
  OPEN_ALL_LIMIT,
  openTaskTabsBehind,
  rememberTaskTab,
  setTaskTabSettings,
  showTaskTab,
  useTaskTab,
  useTaskTabRecords,
  useTaskTabSettings,
  useTaskTabStrip,
  type TaskTabTarget,
} from "./taskTabs.ts";
import "./taskTabs.css";

type GlyphKind =
  | "todo"
  | "queued"
  | "idea"
  | "progress"
  | "review"
  | "needs-you"
  | "verify"
  | "done"
  | "blocked"
  | "failed"
  | "cancelled";

const GLYPH_BY_STATUS: Readonly<Record<string, GlyphKind>> = {
  "needs you": "needs-you",
  "needs input": "needs-you",
  failed: "failed",
  blocked: "blocked",
  "in review": "review",
  "in progress": "progress",
  "to do": "todo",
  queued: "queued",
  backlog: "queued",
  "to verify": "verify",
  "needs review": "verify",
  idea: "idea",
  done: "done",
  cancelled: "cancelled",
};

const GLYPH_COLOR: Readonly<Record<GlyphKind, string>> = {
  todo: "text-muted-foreground",
  queued: "text-muted-foreground",
  idea: "text-muted-foreground",
  progress: "text-info",
  review: "text-info",
  "needs-you": "text-warning",
  verify: "text-success",
  done: "text-success",
  blocked: "text-destructive",
  failed: "text-destructive",
  cancelled: "text-muted-foreground",
};

/**
 * A task's status as one small mark, for places too narrow for the status name: a ring
 * that fills as the work moves on, in the status's colour.
 */
export function TaskStatusGlyph(props: { readonly status: string; readonly className?: string }) {
  const kind = GLYPH_BY_STATUS[statusGroupKey(props.status)] ?? "todo";
  const ring = { cx: 8, cy: 8, r: 5.75, fill: "none", stroke: "currentColor", strokeWidth: 1.5 };
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden
      data-task-status-glyph={kind}
      className={cn("size-4 shrink-0", GLYPH_COLOR[kind], props.className)}
    >
      {kind === "queued" ? (
        <circle {...ring} strokeDasharray="2.4 2.1" />
      ) : kind === "idea" ? (
        <circle {...ring} strokeDasharray="0.1 2.9" strokeLinecap="round" />
      ) : kind === "done" || kind === "failed" ? (
        <circle cx={8} cy={8} r={6.5} fill="currentColor" />
      ) : (
        <circle {...ring} />
      )}
      {kind === "progress" ? (
        <path d="M8 4.5a3.5 3.5 0 0 1 0 7z" fill="currentColor" />
      ) : kind === "review" ? (
        <path d="M8 4.5a3.5 3.5 0 1 1-3.5 3.5H8z" fill="currentColor" />
      ) : kind === "needs-you" ? (
        <circle cx={8} cy={8} r={2.75} fill="currentColor" />
      ) : kind === "verify" ? (
        <path
          d="m5.6 8.2 1.7 1.7 3.2-3.6"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : kind === "done" ? (
        <path
          d="m5.2 8.3 1.9 1.9 3.7-4.1"
          fill="none"
          stroke="var(--background)"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : kind === "failed" ? (
        <path
          d="m5.9 5.9 4.2 4.2m0-4.2-4.2 4.2"
          fill="none"
          stroke="var(--background)"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
      ) : kind === "blocked" ? (
        <path d="M5.4 8h5.2" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      ) : kind === "cancelled" ? (
        <path d="m5.6 10.4 4.8-4.8" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
      ) : null}
    </svg>
  );
}

/** A task tab's icon in the panel's tab strip: the status, and a dot until the tab was looked at. */
export function TaskTabIcon(props: { readonly instanceId: string; readonly className?: string }) {
  const tab = useTaskTab(props.instanceId);
  return (
    <>
      <TaskStatusGlyph
        status={tab?.status ?? ""}
        {...(props.className ? { className: props.className } : {})}
      />
      {tab?.unseen ? (
        <span
          aria-hidden
          data-task-tab-unseen=""
          className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-primary ring-2 ring-(--task-tab-surface,var(--background))"
        />
      ) : null}
    </>
  );
}

const typing = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !==
    null;

/** Where the open task tabs lead from one of them. */
function useTaskTabQueue(panelRef: ScopedThreadRef, currentKey: string) {
  const strip = useTaskTabStrip(panelRef);
  const tabs = useTaskTabRecords();
  const index = strip.keys.indexOf(currentKey);
  return {
    ...strip,
    tabs,
    index,
    previousKey: index > 0 ? (strip.keys[index - 1] ?? null) : null,
    nextKey: index >= 0 ? (strip.keys[index + 1] ?? null) : null,
    nextWaitingKey: nextWaitingTaskTab(strip.keys, currentKey, tabs),
    finishedKeys: strip.keys.filter((key) => isTaskTabFinished(tabs[key])),
  };
}

/**
 * The header of a task's own tab: the status, which the person changes most while going
 * through tasks, and the way to the other open tasks.
 */
export function TaskTabHeader(props: {
  readonly panelRef: ScopedThreadRef;
  readonly task: {
    readonly environmentId: EnvironmentId;
    readonly id: string;
    readonly title: string;
    readonly status: string;
    readonly archivedAt: string | null;
  };
  readonly statusOptions: readonly string[];
  readonly canMutate: boolean;
  readonly saving: boolean;
  readonly onStatusChange: (status: string) => void;
}) {
  const gt = useGT();
  const { task } = props;
  const key = taskKey(task);
  const queue = useTaskTabQueue(props.panelRef, key);
  const settings = useTaskTabSettings();
  const [listOpen, setListOpen] = useState(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the tab strip reads the task from the tab store, which the open details keep current
  useEffect(() => {
    rememberTaskTab(key, {
      title: task.title,
      status: task.status,
      archived: task.archivedAt !== null,
    });
    markTaskTabSeen(key);
  }, [key, task.archivedAt, task.status, task.title]);

  const go = (target: string | null) => {
    if (target) showTaskTab(props.panelRef, target, true);
  };
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return;
    const chord = (event.metaKey || event.ctrlKey) && event.altKey;
    const plain = !event.metaKey && !event.ctrlKey && !event.altKey && !typing(event.target);
    const next = (plain && event.key === "j") || (chord && event.key === "ArrowDown");
    const previous = (plain && event.key === "k") || (chord && event.key === "ArrowUp");
    if (!next && !previous) return;
    const target = next ? queue.nextKey : queue.previousKey;
    if (!target) return;
    event.preventDefault();
    go(target);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window keydown listener for the next and previous task shortcuts while this tab is shown
  useEffect(() => {
    const handler = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5" data-task-tab-header="">
      {props.canMutate ? (
        <Select
          value={task.status}
          disabled={props.saving}
          onValueChange={(status) => {
            if (status && status !== task.status) props.onStatusChange(status);
          }}
        >
          <SelectTrigger
            size="sm"
            className="w-auto min-w-0 max-w-[55%] gap-1.5 ps-2"
            aria-label={gt`Task status`}
            data-task-tab-status=""
          >
            <TaskStatusGlyph status={task.status} />
            <SelectValue>{task.status}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {props.statusOptions.map((status) => (
              <SelectItem key={status} value={status}>
                <span className="flex items-center gap-2">
                  <TaskStatusGlyph status={status} />
                  {status}
                </span>
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      ) : (
        <span className="flex min-w-0 items-center gap-1.5 text-sm">
          <TaskStatusGlyph status={task.status} />
          <span className="truncate">{task.status}</span>
        </span>
      )}
      <span className="min-w-0 flex-1" />
      {queue.keys.length > 1 ? (
        <div
          className="flex h-8 shrink-0 items-center rounded-(--control-radius) border border-input bg-popover text-sm shadow-xs/5 sm:h-7 dark:bg-input/32"
          data-task-tab-stepper=""
        >
          <SharedTooltipTrigger
            render={
              <button
                type="button"
                className={STEP_BUTTON_CLASS}
                aria-label={gt`Previous task`}
                disabled={queue.previousKey === null}
                onClick={() => go(queue.previousKey)}
              />
            }
            label={
              <span className="flex items-center gap-1.5">
                {gt`Previous task`} <Kbd>K</Kbd>
              </span>
            }
          >
            <ChevronLeftIcon className="size-4" />
          </SharedTooltipTrigger>
          <Popover open={listOpen} onOpenChange={setListOpen}>
            <PopoverTrigger
              className="flex h-full cursor-pointer items-center gap-1 border-x border-input px-2 tabular-nums outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-popup-open:bg-accent"
              aria-label={gt`Open tasks`}
              data-task-tab-count=""
            >
              <span>
                {queue.index + 1}
                <span className="text-muted-foreground"> / {queue.keys.length}</span>
              </span>
              <ChevronDownIcon className="size-3.5 text-muted-foreground" />
            </PopoverTrigger>
            <PopoverPopup align="end" padding="none" width="md" sideOffset={6}>
              <TaskTabList
                panelRef={props.panelRef}
                currentKey={key}
                keys={queue.keys}
                finishedKeys={queue.finishedKeys}
                closeFinished={settings.closeFinished}
                onPick={(target) => {
                  setListOpen(false);
                  go(target);
                }}
              />
            </PopoverPopup>
          </Popover>
          <SharedTooltipTrigger
            render={
              <button
                type="button"
                className={STEP_BUTTON_CLASS}
                aria-label={gt`Next task`}
                disabled={queue.nextKey === null}
                onClick={() => go(queue.nextKey)}
              />
            }
            label={
              <span className="flex items-center gap-1.5">
                {gt`Next task`} <Kbd>J</Kbd>
              </span>
            }
          >
            <ChevronRightIcon className="size-4" />
          </SharedTooltipTrigger>
        </div>
      ) : null}
    </div>
  );
}

const STEP_BUTTON_CLASS =
  "flex h-full w-7 cursor-pointer items-center justify-center text-muted-foreground outline-none first:rounded-s-[calc(var(--control-radius)-1px)] last:rounded-e-[calc(var(--control-radius)-1px)] hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

/** Every open task tab in the strip's order: the way around a strip too long to see whole. */
function TaskTabList(props: {
  readonly panelRef: ScopedThreadRef;
  readonly currentKey: string;
  readonly keys: readonly string[];
  readonly finishedKeys: readonly string[];
  readonly closeFinished: boolean;
  readonly onPick: (taskKey: string) => void;
}) {
  const gt = useGT();
  const tabs = useTaskTabRecords();
  const finished = new Set(props.finishedKeys);
  return (
    <div className="flex max-h-[min(28rem,70vh)] w-full flex-col" data-task-tab-list="">
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5">
        <span className="text-xs font-medium text-muted-foreground">
          {gt`Open tasks`} · {props.keys.length}
        </span>
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Kbd>J</Kbd>
          {gt({ context: "keyboard hint: goes to the next task" })`next`}
          <Kbd className="ms-1.5">K</Kbd>
          {gt({ context: "keyboard hint: goes to the previous task" })`previous`}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">
        {props.keys.map((key) => {
          const tab = tabs[key];
          const current = key === props.currentKey;
          return (
            <div
              key={key}
              className={cn(
                "group/row relative flex min-h-8 items-center gap-2 rounded-md ps-2 pe-1 text-sm",
                current ? "bg-accent" : "hover:bg-accent/60",
              )}
              data-current={current || undefined}
              ref={current ? (node) => node?.scrollIntoView({ block: "center" }) : undefined}
            >
              <span className="relative flex shrink-0">
                <TaskStatusGlyph status={tab?.status ?? ""} />
                {tab?.unseen ? (
                  <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-primary ring-2 ring-popover" />
                ) : null}
              </span>
              <button
                type="button"
                className={cn(
                  "min-w-0 flex-1 cursor-pointer truncate py-1.5 text-left outline-none before:absolute before:inset-0 before:rounded-md focus-visible:before:ring-2 focus-visible:before:ring-inset focus-visible:before:ring-ring",
                  finished.has(key) && !current && "text-muted-foreground",
                  tab?.unseen && "font-medium",
                )}
                onClick={() => props.onPick(key)}
              >
                {tab?.title || gt`Task`}
              </button>
              <span className="shrink-0 text-xs text-muted-foreground group-hover/row:hidden">
                {tab?.status}
              </span>
              <button
                type="button"
                className="relative hidden size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:flex focus-visible:ring-2 focus-visible:ring-ring group-hover/row:flex"
                aria-label={gt`Close ${{ title: tab?.title ?? "" }}`}
                onClick={() => closeTaskTabs(props.panelRef, [key])}
              >
                <XIcon className="size-3.5" />
              </button>
            </div>
          );
        })}
      </div>
      <div className="flex flex-col gap-1 border-t border-border px-3 py-2">
        <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
          <span>
            {gt`Close finished tabs for me`}
            <span className="block text-xs text-muted-foreground">
              {gt`A tab closes once its task has moved on.`}
            </span>
          </span>
          <Switch
            checked={props.closeFinished}
            onCheckedChange={(closeFinished) => setTaskTabSettings({ closeFinished })}
          />
        </label>
        <div className="-mx-1.5 flex items-center gap-1 pt-1">
          <Button
            variant="ghost"
            size="xs"
            disabled={props.finishedKeys.length === 0}
            onClick={() => closeTaskTabs(props.panelRef, props.finishedKeys)}
          >
            <CheckIcon />
            {gt`Close finished`}
            {props.finishedKeys.length > 0 ? (
              <span className="tabular-nums text-muted-foreground">
                {props.finishedKeys.length}
              </span>
            ) : null}
          </Button>
          <span className="flex-1" />
          <Button
            variant="ghost"
            size="xs"
            onClick={() => closeTaskTabs(props.panelRef, props.keys)}
          >
            {gt`Close all`}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * After the task's status changed in its tab: where the task went, and one press to the next
 * task that still waits. It never moves the person on its own.
 */
export function TaskTabNextBar(props: {
  readonly panelRef: ScopedThreadRef;
  readonly taskKey: string;
}) {
  const gt = useGT();
  const tab = useTaskTab(props.taskKey);
  const queue = useTaskTabQueue(props.panelRef, props.taskKey);
  const status = tab?.status ?? "";
  // The status this visit started with: the bar shows once the task has left it.
  const [seenStatus, setSeenStatus] = useState(status);
  if (seenStatus === "" && status !== "") setSeenStatus(status);
  const moved =
    seenStatus !== "" && status !== "" && statusGroupKey(status) !== statusGroupKey(seenStatus);
  const nextKey = queue.nextWaitingKey;
  const next = () => {
    if (nextKey) showTaskTab(props.panelRef, nextKey, true);
    else if (queue.listSurfaceId)
      useRightPanelStore.getState().activateSurface(props.panelRef, queue.listSurfaceId);
    else closeTaskTabs(props.panelRef, [props.taskKey]);
  };
  if (!moved) return null;
  const waiting = queue.keys.filter(
    (key) => key !== props.taskKey && !isTaskTabFinished(queue.tabs[key]),
  ).length;
  return (
    <div
      className="task-tab-next-bar pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-3"
      data-task-tab-next-bar=""
    >
      <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-xl border border-border bg-popover py-1.5 ps-3 pe-1.5 text-sm shadow-[0_10px_30px_-10px_rgb(0_0_0/0.35),0_2px_6px_-2px_rgb(0_0_0/0.12)] dark:border-white/12 dark:bg-[color-mix(in_srgb,var(--popover),white_6%)]">
        <TaskStatusGlyph status={status} />
        <span className="min-w-0 truncate">
          {gt`Moved to ${{ status }}`}
          <span className="text-muted-foreground">
            {waiting > 0 ? ` · ${gt`${{ count: waiting }} left`}` : ` · ${gt`none left`}`}
          </span>
        </span>
        <Button size="sm" className="ms-1 shrink-0" onClick={next}>
          {nextKey ? (
            <>
              {gt`Next task`}
              {nextKey === queue.nextKey ? (
                <Kbd className="-me-1 bg-white/20 text-primary-foreground">J</Kbd>
              ) : (
                <ChevronRightIcon />
              )}
            </>
          ) : queue.listSurfaceId ? (
            <>
              <ListIcon />
              {gt`Back to the list`}
            </>
          ) : (
            gt`Close tab`
          )}
        </Button>
        <button
          type="button"
          className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={gt`Stay on this task`}
          onClick={() => setSeenStatus(status)}
        >
          <XIcon className="size-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * With "Close finished tabs for me" on: a tab whose task has moved on closes, but never the
 * one on screen. That one closes when the person leaves it.
 */
export function useCloseFinishedTaskTabs(panelRef: ScopedThreadRef) {
  const { closeFinished } = useTaskTabSettings();
  const strip = useTaskTabStrip(panelRef);
  const tabs = useTaskTabRecords();
  const closing = closeFinished
    ? strip.keys.filter((key) => key !== strip.activeKey && isTaskTabFinished(tabs[key]))
    : [];
  const packed = closing.join("\n");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- closes tabs in the panel store when the tab store says their tasks moved on
  useEffect(() => {
    if (packed === "") return;
    // A moment, so the tab is seen to change before it goes.
    const timer = setTimeout(() => closeTaskTabs(panelRef, packed.split("\n")), 900);
    return () => clearTimeout(timer);
  }, [packed, panelRef]);
}

interface OpenableTask {
  readonly environmentId: EnvironmentId;
  readonly id: string;
  readonly title: string;
  readonly status: string;
}

/**
 * "Open all" of a status group: every task of the group as a tab behind the list. A large
 * group asks first, and no group opens more than `OPEN_ALL_LIMIT` tabs at once.
 */
export function useOpenTaskGroup(panelRef: ScopedThreadRef): {
  readonly openGroup: (group: TaskStatusGroup<OpenableTask>) => void;
  readonly dialog: ReactNode;
} {
  const gt = useGT();
  const [asking, setAsking] = useState<{
    readonly title: string;
    readonly count: number;
    readonly targets: readonly TaskTabTarget[];
  } | null>(null);
  const open = (title: string, targets: readonly TaskTabTarget[]) => {
    const opened = openTaskTabsBehind(panelRef, targets);
    const first = targets[0];
    toastManager.add({
      type: "success",
      title:
        opened === 0
          ? gt`These tasks are already open`
          : opened === 1
            ? gt`Opened 1 task from ${{ title }}`
            : gt`Opened ${{ opened }} tasks from ${{ title }}`,
      ...(opened < targets.length && opened > 0
        ? { description: gt`${{ count: targets.length - opened }} already had a tab.` }
        : {}),
      ...(first
        ? {
            actionProps: {
              children: gt`Go to the first`,
              onClick: () => showTaskTab(panelRef, first.key),
            },
          }
        : {}),
    });
  };
  const openGroup = (group: TaskStatusGroup<OpenableTask>) => {
    const targets = group.tasks.map((task) => ({
      key: taskKey(task),
      title: task.title,
      status: task.status,
    }));
    const count = Math.max(group.count, targets.length);
    if (count > OPEN_ALL_CONFIRM_ABOVE) setAsking({ title: group.title, count, targets });
    else open(group.title, targets);
  };
  const most = asking ? Math.min(asking.count, OPEN_ALL_LIMIT) : 0;
  const dialog = (
    <AlertDialog
      open={asking !== null}
      onOpenChange={(next) => (next ? undefined : setAsking(null))}
    >
      <AlertDialogPopup data-task-open-all-dialog="">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {asking && asking.count > OPEN_ALL_LIMIT
              ? gt`Open the first ${{ most }} tasks?`
              : gt`Open ${{ most }} tasks?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {asking && asking.count > OPEN_ALL_LIMIT
              ? gt`${{ title: asking.title }} has ${{ count: asking.count }} tasks. They open ${{ most }} at a time, each in its own tab. You stay on the list.`
              : gt`Each task of ${{ title: asking?.title ?? "" }} opens in its own tab. You stay on the list.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>{gt`Cancel`}</AlertDialogClose>
          <Button
            variant="outline"
            onClick={() => {
              if (asking) open(asking.title, asking.targets.slice(0, OPEN_ALL_CONFIRM_ABOVE));
              setAsking(null);
            }}
          >
            {gt`Open the first ${{ count: OPEN_ALL_CONFIRM_ABOVE }}`}
          </Button>
          <Button
            onClick={() => {
              if (asking) open(asking.title, asking.targets.slice(0, OPEN_ALL_LIMIT));
              setAsking(null);
            }}
          >
            {asking && asking.count > OPEN_ALL_LIMIT
              ? gt`Open ${{ most }}`
              : gt`Open all ${{ most }}`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
  return { openGroup, dialog };
}
