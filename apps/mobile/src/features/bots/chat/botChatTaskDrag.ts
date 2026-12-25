import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import * as Haptics from "expo-haptics";
import { createContext, useSyncExternalStore } from "react";
import { makeMutable, withTiming } from "react-native-reanimated";

/** A task being dragged to a phone bot chat's composer from its Tasks list. */
export interface DraggedTask {
  readonly environmentId: string;
  readonly taskId: string;
  readonly title: string;
  /** The project whose badge the row shows. */
  readonly project?: EnvironmentProject | null;
}

export interface TaskDrag {
  readonly threadKey: string;
  readonly task: DraggedTask;
  /** Letting go here adds the task to the message. */
  readonly over: boolean;
  /** False once let go, while the card lands or goes back. */
  readonly held: boolean;
}

/** The finger, in the window. One finger drags at a time, so there is one for every chat. */
export const taskDragPoint = { x: makeMutable(0), y: makeMutable(0) };
/** 0 before the task is lifted and once it has landed, 1 while it is held. */
export const taskDragPresence = makeMutable(0);

const LIFT_MS = 140;
const DROP_MS = 140;
const RETURN_MS = 200;

let drag: TaskDrag | null = null;
/** The chat whose composer a task's tab is over. */
let tabOver: string | null = null;
let origin = { x: 0, y: 0 };
const targets = new Map<string, TaskDropTarget>();
const listeners = new Set<() => void>();

/**
 * A bot chat's composer: whether a point is over it, where a task lands, and adding the task.
 * Registered only while the composer takes quotes, so a locked one shows and takes nothing.
 */
export interface TaskDropTarget {
  readonly contains: (y: number) => boolean;
  readonly landing: () => { readonly x: number; readonly y: number };
  readonly add: (task: DraggedTask) => void;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function set(next: TaskDrag | null) {
  drag = next;
  for (const listener of listeners) listener();
}

export function registerTaskDropTarget(threadKey: string, target: TaskDropTarget) {
  targets.set(threadKey, target);
  set(drag);
  return () => {
    if (targets.get(threadKey) !== target) return;
    targets.delete(threadKey);
    set(drag);
  };
}

export function liftTask(threadKey: string, task: DraggedTask, x: number, y: number) {
  origin = { x, y };
  taskDragPoint.x.set(x);
  taskDragPoint.y.set(y);
  taskDragPresence.set(0);
  taskDragPresence.set(withTiming(1, { duration: LIFT_MS }));
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  set({ threadKey, task, over: targets.get(threadKey)?.contains(y) ?? false, held: true });
}

export function setTaskDragOver(over: boolean) {
  // A card on its way back crosses the composer without being over it.
  if (drag === null || !drag.held || drag.over === over) return;
  if (over) void Haptics.selectionAsync();
  set({ ...drag, over });
}

/**
 * Shows the composer of this chat as taking the task whose tab is over it, or none. A tab has no
 * "ready" look: it also closes above the composer, which must not look like a way to add it.
 */
export function setTaskTabOver(threadKey: string | null) {
  if (tabOver === threadKey) return;
  tabOver = threadKey;
  set(drag);
}

/** Lets the task go: over the composer it is quoted there, anywhere else it goes back. */
export function endTaskDrag(y: number | null) {
  if (drag === null || !drag.held) return;
  const target = targets.get(drag.threadKey);
  const dropped = y !== null && target !== undefined && target.contains(y);
  const { task } = drag;
  const to = dropped ? target.landing() : origin;
  const duration = dropped ? DROP_MS : RETURN_MS;
  taskDragPoint.x.set(withTiming(to.x, { duration }));
  taskDragPoint.y.set(withTiming(to.y, { duration }));
  taskDragPresence.set(withTiming(0, { duration }));
  if (dropped) {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    target.add(task);
  }
  const ended = { ...drag, over: false, held: false };
  set(ended);
  // The card has faded by then; a new drag has replaced it if the finger was quick.
  setTimeout(() => {
    if (drag === ended) set(null);
  }, duration);
}

/** Puts the task back when its chat or list goes away, and the gesture that would end the drag. */
export function leaveTaskDrag(threadKey: string) {
  if (drag?.threadKey === threadKey) endTaskDrag(null);
}

export function useTaskDrag(threadKey: string) {
  const read = () => (drag?.threadKey === threadKey ? drag : null);
  return useSyncExternalStore(subscribe, read, read);
}

/** What the composer shows: "ready" while a task is held, "over" while letting go adds it. */
export function useTaskDropState(threadKey: string) {
  const read = () =>
    tabOver === threadKey
      ? ("over" as const)
      : drag?.threadKey !== threadKey || !drag.held || !targets.has(threadKey)
        ? null
        : drag.over
          ? ("over" as const)
          : ("ready" as const);
  return useSyncExternalStore(subscribe, read, read);
}

/** Whether this task is the one being dragged from the list; its row and its tab dim in place. */
export function useIsTaskLifted(taskId: string) {
  const read = () => drag?.task.taskId === taskId;
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * Set around the Tasks list in a phone bot chat's panel: a row says which task the finger came
 * down on, which the list's one drag gesture then lifts.
 */
export const TaskRowGrabContext = createContext<((task: DraggedTask) => void) | null>(null);
