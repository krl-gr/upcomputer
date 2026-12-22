import type { ArtifactChange, TaskChange } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

import { isUnknownMethodError } from "./unknownMethod.ts";

/** A server without the stream gets it only with an update, so it is asked rarely. */
const UNKNOWN_METHOD_RETRY_MS = 300_000;

/** The stream ended without an error, as when its computer goes away; it reconnects. */
export class TaskChangeStreamEnded extends Schema.TaggedError<TaskChangeStreamEnded>()(
  "TaskChangeStreamEnded",
  {},
) {
  override get message(): string {
    return "Task change stream disconnected.";
  }
}

export type TaskChangeListener = (change: TaskChange) => void;
type SubscribeChanges<Change> = (
  listener: (change: Change) => void,
  onError?: (error: unknown) => void,
) => () => void;
export type SubscribeTaskChanges = SubscribeChanges<TaskChange>;
export type SubscribeArtifactChanges = SubscribeChanges<ArtifactChange>;

/** One stream per environment, shared by the list and selected task details. */
export const createTaskChangeSubscription = (
  open: (signal: AbortSignal, listener: TaskChangeListener) => Promise<void>,
  retryDelay?: number,
): SubscribeTaskChanges =>
  createChangeSubscription(
    open,
    (sequence, missed) => ({
      kind: "sync",
      sequence,
      taskIds: [],
      rootThreadIds: [],
      listChanged: true,
      runsChanged: true,
      ...(missed?.reminders ? { reminders: missed.reminders } : {}),
    }),
    retryDelay,
  );

/** The environment's artifact changes, for every list and open artifact. */
export const createArtifactChangeSubscription = (
  open: (signal: AbortSignal, listener: (change: ArtifactChange) => void) => Promise<void>,
  retryDelay?: number,
): SubscribeArtifactChanges =>
  createChangeSubscription(
    open,
    (sequence, missed) => ({
      kind: "sync",
      sequence,
      artifactIds: [],
      ...(missed?.created ? { created: missed.created } : {}),
    }),
    retryDelay,
  );

function createChangeSubscription<
  Change extends { readonly kind: string; readonly sequence: number },
>(
  open: (signal: AbortSignal, listener: (change: Change) => void) => Promise<void>,
  /** "Read everything again", with what `missed`, the event after a gap, says only once. */
  sync: (sequence: number, missed?: Change) => Change,
  retryDelay = 1_000,
): SubscribeChanges<Change> {
  type Listener = (change: Change) => void;
  const listeners = new Map<Listener, ((error: unknown) => void) | undefined>();
  // Listeners that have had an event since subscribing; a drop is silent only for them.
  const served = new Set<Listener>();
  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastSequence: number | undefined;
  let connected = false;
  let attempts = 0;
  const start = () => {
    const active = new AbortController();
    controller = active;
    void open(active.signal, (event) => {
      if (active.signal.aborted) return;
      const gap =
        event.kind !== "sync" &&
        (lastSequence === undefined || event.sequence !== lastSequence + 1);
      if (event.kind !== "sync" && lastSequence !== undefined && event.sequence <= lastSequence)
        return;
      lastSequence = event.sequence;
      connected = true;
      attempts = 0;
      const delivered = gap ? sync(event.sequence, event) : event;
      for (const listener of listeners.keys()) {
        served.add(listener);
        listener(delivered);
      }
    }).then(
      () => retry(new TaskChangeStreamEnded()),
      (error) => retry(error),
    );
    function retry(error: unknown) {
      if (active.signal.aborted || listeners.size === 0) return;
      connected = false;
      // A served listener resyncs on reconnect and keeps its data; one still waiting for its first
      // load hears the failure, so it stops waiting.
      for (const [listener, onError] of listeners) if (!served.has(listener)) onError?.(error);
      // Backoff only on connection failures, never periodic data polling.
      timer = setTimeout(
        start,
        isUnknownMethodError(error)
          ? UNKNOWN_METHOD_RETRY_MS
          : Math.min(retryDelay * 2 ** attempts++, 30_000),
      );
    }
  };
  return (listener, onError) => {
    listeners.set(listener, onError);
    if (listeners.size === 1) start();
    else if (connected)
      queueMicrotask(() => {
        if (!listeners.has(listener) || !connected) return;
        served.add(listener);
        listener(sync(lastSequence!));
      });
    return () => {
      listeners.delete(listener);
      served.delete(listener);
      if (listeners.size === 0) {
        controller?.abort();
        clearTimeout(timer);
        connected = false;
        lastSequence = undefined;
        attempts = 0;
      }
    };
  };
}
