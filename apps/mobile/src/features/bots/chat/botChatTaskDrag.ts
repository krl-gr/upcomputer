import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  ASSISTANT_CITATION_MAX_TEXT_LENGTH,
  ASSISTANT_CITATION_TASK_TITLE_LENGTH,
  TaskOutputCitation,
} from "@t3tools/contracts";
import {
  serializeAssistantCitation,
  splitsSurrogatePair,
} from "@t3tools/shared/assistantCitations";
import { Option, Schema } from "effect";
import * as Haptics from "expo-haptics";
import { createContext, useSyncExternalStore } from "react";
import { makeMutable, withTiming } from "react-native-reanimated";

/** A task being dragged to a phone bot chat's composer, from the Tasks list or from its tab. */
export interface DraggedTask {
  readonly environmentId: string;
  readonly taskId: string;
  readonly title: string;
  /** From the list: the project whose badge the row shows. A task's tab shows the task icon. */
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
let origin = { x: 0, y: 0 };
const targets = new Map<string, TaskDropTarget>();
const listeners = new Set<() => void>();

/** A bot chat's composer: whether a point is over it, where a task lands, and adding the task. */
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
  return () => {
    if (targets.get(threadKey) === target) targets.delete(threadKey);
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

export function useTaskDrag(threadKey: string) {
  const read = () => (drag?.threadKey === threadKey ? drag : null);
  return useSyncExternalStore(subscribe, read, read);
}

/** What the composer shows: "ready" while a task is held, "over" while letting go adds it. */
export function useTaskDropState(threadKey: string) {
  const read = () =>
    drag?.threadKey !== threadKey || !drag.held
      ? null
      : drag.over
        ? ("over" as const)
        : ("ready" as const);
  return useSyncExternalStore(subscribe, read, read);
}

/** Whether this task is the one being dragged; its row or tab dims in place. */
export function useIsTaskLifted(taskId: string) {
  const read = () => drag?.task.taskId === taskId;
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * Set around the Tasks list in a phone bot chat's panel: a row says which task the finger came
 * down on, which the list's one drag gesture then lifts.
 */
export const TaskRowGrabContext = createContext<((task: DraggedTask) => void) | null>(null);

const decodeCitation = Schema.decodeOption(TaskOutputCitation);

function clip(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return value.slice(0, splitsSurrogatePair(value, maxLength) ? maxLength - 1 : maxLength);
}

/** The task as a quote in a draft: the desktop's citation, with the title as its text. */
export function taskQuote(task: DraggedTask): string | null {
  const title = task.title.trim();
  const text = clip(title, ASSISTANT_CITATION_MAX_TEXT_LENGTH);
  const citation = Option.getOrNull(
    decodeCitation({
      version: 1,
      environmentId: task.environmentId,
      taskId: task.taskId,
      taskTitle: clip(title, ASSISTANT_CITATION_TASK_TITLE_LENGTH),
      text,
      start: 0,
      end: text.length,
      prefix: "",
      suffix: "",
    }),
  );
  return citation && `${serializeAssistantCitation(citation)} `;
}
