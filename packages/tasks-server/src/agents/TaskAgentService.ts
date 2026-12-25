import {
  sameTaskStatus,
  LEGACY_TASK_WORKFLOW_VERSION,
  type TaskWorkflowVersion,
  TaskAgentRunId,
  TaskEventId,
  type Task,
  type TaskAgent,
  type TaskAgentRun,
} from "@t3tools/tasks-contracts/v1";
import {
  CommandId,
  type EnvironmentId,
  MessageId,
  type NodeId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import {
  isOrchestrationV2WorkActive,
  type OrchestrationV2Run,
  type OrchestrationV2Subagent,
} from "@t3tools/contracts/orchestrationV2";
import { taskAgentRunEndInterruptReason } from "@t3tools/shared/taskAgentRunInterrupt";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import {
  forkParked,
  isActiveRun,
  ProjectStoreV2,
  registerRestartContinuationGate,
  ThreadManagementService,
  type RestartContinuationGate,
} from "../../../../apps/server/src/extensionApi.ts";
import { retryOperational } from "../retryOperational.ts";
import { agentRunModes, broaderRunMode, type RunModes } from "./runModes.ts";
import { TaskRepository } from "../persistence/TaskRepository.ts";
import {
  composeTaskPromptSettings,
  TaskPromptSettingsStore,
} from "../persistence/TaskPromptSettingsStore.ts";
import { RECENT_EVENTS_READ_LIMIT } from "./TaskAgentRunContext.ts";
import {
  claimLine,
  prompt,
  remoteContinuation,
  remotePrompt,
  type RunTrigger,
} from "./TaskAgentRunPrompt.ts";
import {
  RemoteComputerError,
  RemoteTaskAgentRuns,
  type RemoteRunTarget,
} from "./RemoteTaskAgentRuns.ts";
import {
  BLOCKED_TASK_STATUS,
  FAILED_TASK_STATUS,
  RESUMED_TASK_STATUS,
  statusForPerson,
} from "./runStatuses.ts";
import {
  appendToOutput,
  latestFinalizedAssistantMessage,
  makeTaskAgentResultConsumer,
  statusSetDuringRemoteRun,
} from "./TaskAgentResultFinalization.ts";
import { makeFirstUseRecorder } from "../telemetry/firstUse.ts";
import { makeAgentRunFinishedRecorder, type AgentRunReasonCode } from "../telemetry/agentRuns.ts";

export { BLOCKED_TASK_STATUS, FAILED_TASK_STATUS, RESUMED_TASK_STATUS };

export type TaskChangedReason =
  | "created"
  | "updated"
  | "deleted"
  | "tag-added"
  | "tag-removed"
  | "archived"
  | "unarchived"
  | "not-before-reached"
  | "run-finished";
export type TaskAgentChangedReason = "upserted" | "deleted";

export interface TaskChangedInput {
  /** The task as this change left it. */
  readonly task: Task;
  readonly reason: TaskChangedReason;
  /**
   * A run that gave up its claim in this change. It ends as completed, or as
   * blocked (see BLOCKED_TASK_STATUS), decided from `task`, so an edit made
   * before the change is reconciled does not change the run's outcome.
   */
  readonly releasedRunId?: TaskAgentRunId | null;
  /**
   * The broadest modes an agent this change starts may run in, checked against
   * the agent as stored when it starts; null starts none. Set when an agent's
   * tool call caused the change; absent for a person or the server.
   */
  readonly startCeiling?: RunModes | null;
}

export interface TaskAgentChangedInput {
  readonly agent: TaskAgent;
  readonly reason: TaskAgentChangedReason;
}

export type MessageRunResult =
  | {
      readonly ok: true;
      /** The messaged run when it was active, else the continuation run. */
      readonly run: TaskAgentRun;
      readonly continued: boolean;
    }
  | {
      readonly ok: false;
      readonly error: string;
      /** The agent's active run on the task, when that is what refused the message. */
      readonly activeRunId?: TaskAgentRunId;
    };

export interface TaskAgentServiceShape {
  readonly scheduleTaskChanged: (input: TaskChangedInput) => Effect.Effect<void>;
  readonly scheduleAgentChanged: (input: TaskAgentChangedInput) => Effect.Effect<void>;
  /**
   * Stops an active run as `stopped`. None when the run does not exist. On a linked computer that
   * does not answer, the run ends here, its `remoteStop` stays set, and it is stopped there later.
   */
  readonly stopRun: (input: {
    readonly id: TaskAgentRunId;
  }) => Effect.Effect<Option.Option<TaskAgentRun>, unknown>;
  /**
   * Sends a user turn into a run's thread. An active run receives it as is; an
   * ended run continues as a new run on the same thread. Triggers and
   * notBefore do not apply.
   */
  readonly messageRun: (input: {
    readonly id: TaskAgentRunId;
    readonly text: string;
  }) => Effect.Effect<MessageRunResult, unknown>;
  readonly recover: Effect.Effect<void, unknown>;
}

/**
 * Which run gave up its claim in a task update. When the caller is the task's
 * own active run, an explicit assignment to anything but itself releases it.
 * Otherwise the run that held the assignment and lost it to null released it.
 */
export function releasedRunId(input: {
  readonly before: Task;
  readonly after: Task;
  readonly requestedAssignee: string | null | undefined;
  readonly callerRun: TaskAgentRun | null;
}): TaskAgentRunId | null {
  const { before, after, requestedAssignee, callerRun } = input;
  if (callerRun !== null && callerRun.taskId === after.id) {
    return requestedAssignee !== undefined && requestedAssignee !== callerRun.id
      ? callerRun.id
      : null;
  }
  return before.assigneeAgentRunId !== null && after.assigneeAgentRunId === null
    ? TaskAgentRunId.make(before.assigneeAgentRunId)
    : null;
}

export function isBlockedTaskStatus(status: string): boolean {
  return sameTaskStatus(status, BLOCKED_TASK_STATUS);
}

export function isFailedTaskStatus(status: string): boolean {
  return sameTaskStatus(status, FAILED_TASK_STATUS);
}

/** Workflow 1 leaves a crashed run's task as it was. */
export function marksCrashedRunsFailed(version: TaskWorkflowVersion): boolean {
  return version !== LEGACY_TASK_WORKFLOW_VERSION;
}

/** Longest task output a blocked release copies into its result event. */
const RELEASE_SUMMARY_MAX_LENGTH = 2_000;

/** What an agent can do about a run that ended without a result (workflow 1). */
export const TASK_AGENT_RUN_RECOVERY_HINT =
  "Review the run, then continue it with agent_run_message, or change the task's status, tags or notBefore to retry.";

/** The same advice in words for the person reading the task output (workflow 1). */
const TASK_AGENT_RUN_PERSON_HINT =
  "Open the run to see what happened, then send it a message to continue, or change the task's status or tags to start over.";

/**
 * Workflow 2 can move the task to Failed, where a tag or notBefore change
 * starts nothing: a retry has to bring it back to a start status.
 */
const TASK_AGENT_RUN_RECOVERY_HINT_V2 =
  "Review the run, then continue it with agent_run_message, or move the task back to a status its agent starts on to retry.";

const TASK_AGENT_RUN_PERSON_HINT_V2 =
  "Open the run to see what happened, then send it a message to continue, or move the task back to the status its worker starts on to start over.";

/** Retry advice for a run that ended without a result, in the install's workflow. */
export function taskAgentRunRecoveryHints(
  version: TaskWorkflowVersion,
  hasChat: boolean,
): {
  readonly agent: string;
  readonly person: string;
} {
  if (!hasChat) {
    // A run that never started on its linked computer has nothing to continue.
    const retry = marksCrashedRunsFailed(version)
      ? "To retry, move the task back to a status its worker starts on."
      : "To retry, change the task's status or tags.";
    return { agent: retry, person: retry };
  }
  return marksCrashedRunsFailed(version)
    ? { agent: TASK_AGENT_RUN_RECOVERY_HINT_V2, person: TASK_AGENT_RUN_PERSON_HINT_V2 }
    : { agent: TASK_AGENT_RUN_RECOVERY_HINT, person: TASK_AGENT_RUN_PERSON_HINT };
}

const RUN_CUT_OFF_REASON =
  "Up.computer closed or restarted while this run was starting or finishing, so it ended early. Retry to run it again.";

/** A short reason from a failure cause, only when it is already readable. */
function readableCauseReason(cause: unknown): string | undefined {
  const error = Cause.isCause(cause) ? Cause.squash(cause) : cause;
  const message =
    typeof error === "string"
      ? error
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { readonly message: unknown }).message)
        : undefined;
  const line = message
    ?.split("\n")[0]
    ?.trim()
    .replace(/[.\s]+$/u, "");
  if (line === undefined || line.length === 0 || line.length > 160) return undefined;
  // Class names, ids, paths and JSON are for logs, not the task output.
  if (/[{}[\]<>`]|\b[A-Za-z]+Error\b|\b\w+_\w+\b|\/\w+\//u.test(line)) return undefined;
  return line.charAt(0).toLowerCase() + line.slice(1);
}

export class TaskAgentService extends Context.Service<TaskAgentService, TaskAgentServiceShape>()(
  "@t3tools/tasks-server/agents/TaskAgentService",
) {}

type ReconciliationJob =
  | { readonly type: "task"; readonly input: TaskChangedInput }
  | { readonly type: "agent"; readonly input: TaskAgentChangedInput };

const RECONCILIATION_QUEUE_CAPACITY = 256;
const ACTIVE_RUN_RECONCILIATION_INTERVAL = Duration.seconds(1);
const NOT_BEFORE_SWEEP_INTERVAL = Duration.seconds(5);
const PENDING_SESSION_START_TIMEOUT_MS = 2 * 60 * 1_000;
const REMOTE_RETRY_MAX_MS = 60 * 1_000;
/** Starts that a linked computer may answer with an error of its own before the run fails. */
const REMOTE_START_ATTEMPTS = 5;
const isRemoteComputerError = Schema.is(RemoteComputerError);
/**
 * The most that one unanswered look adds to the time a linked computer was away. The longest gap
 * between two looks is shorter, so a longer one means this computer slept or was off.
 */
const REMOTE_LOOK_MAX_MS = 3 * 60 * 1_000;
/** How long stopping a run waits to hear whether its linked computer stopped it too. */
const REMOTE_STOP_WAIT = Duration.seconds(15);
/** How long a message to a linked computer may take. A stop of the same run waits for it. */
const REMOTE_MESSAGE_LIMIT = Duration.seconds(15);

/** How long a run waits for what may still arrive; tests shorten it. */
export const TaskAgentRunWaits = Context.Reference<{
  /** For a result, or for the wake a finished delegate owes, after a turn ended. */
  readonly resultGraceMs: number;
  /**
   * Consecutive reconciliation passes (one a second) without word from a
   * delegate's linked environment. Passes, not wall time, so the hours this
   * machine slept do not count against the other one.
   */
  readonly unreachablePasses: number;
  /** Before a linked computer that did not answer is asked again; doubles up to a minute. */
  readonly remoteRetryMs: number;
  /** How long a linked computer is away before the task's history says so; a restart is shorter. */
  readonly remoteLostMs: number;
  /** How long it may be away in all before its run fails; time asleep here does not count. */
  readonly remoteGiveUpMs: number;
}>("@t3tools/tasks-server/agents/TaskAgentRunWaits", {
  defaultValue: () => ({
    resultGraceMs: 2 * 60 * 1_000,
    unreachablePasses: 60 * 60,
    remoteRetryMs: 2_000,
    remoteLostMs: 30_000,
    remoteGiveUpMs: 24 * 60 * 60 * 1_000,
  }),
});

/**
 * Whether a task's kind and audience let an agent start on it at all. Routines
 * never start agents, and a person task starts only an agent that requires
 * tags: adding all of its tags is the explicit hand-off.
 */
export function agentMayTakeTask(
  agent: Pick<TaskAgent, "startTags">,
  task: Pick<Task, "kind" | "audience">,
): boolean {
  if (task.kind === "routine") return false;
  return task.audience !== "person" || agent.startTags.length > 0;
}

function startsOnStatus(agent: Pick<TaskAgent, "startStatuses">, status: string): boolean {
  return agent.startStatuses.some((startStatus) => sameTaskStatus(startStatus, status));
}

/** An archived agent never starts or continues runs, whatever its `enabled` says. */
export function agentWorks(agent: TaskAgent): boolean {
  return agent.enabled && agent.archivedAt === null;
}

/**
 * The archive time after an upsert: `archived` absent keeps the current state, and
 * archiving an archived agent keeps its original time.
 */
export function nextAgentArchivedAt(
  current: string | null,
  archived: boolean | undefined,
  timestamp: string,
): string | null {
  if (archived === undefined) return current;
  return archived ? (current ?? timestamp) : null;
}

/**
 * Task-state part of an agent's trigger. Whether a matching agent actually
 * starts also depends on its previous runs (see `startAgent`).
 */
export function startsForTask(agent: TaskAgent, task: Task, nowMs: number): boolean {
  if (
    typeof task.metadata === "object" &&
    task.metadata !== null &&
    "botId" in task.metadata &&
    task.metadata.botId !== agent.id
  )
    return false;
  if (!agentMayTakeTask(agent, task)) return false;
  if (!agentWorks(agent) || (agent.projectId !== null && agent.projectId !== task.projectId)) {
    return false;
  }
  if (task.archivedAt !== null) return false;
  if (task.notBefore !== null && Date.parse(task.notBefore) > nowMs) return false;
  if (agent.startStatuses.length > 0 && !startsOnStatus(agent, task.status)) return false;
  if (agent.startTags.length === 0) return true;
  const tags = new Set(task.tags);
  return agent.startTags.every((tag) => tags.has(tag));
}

/**
 * Why an agent task in a status agents start on will wait: an enabled agent
 * starts on its status, but none takes it with these tags or this project, for
 * example after a typo in a tag. Statuses no agent starts on are parked on
 * purpose and are not reported.
 */
export function noMatchingAgentReason(
  agents: ReadonlyArray<TaskAgent>,
  task: Task,
  nowMs: number,
): string | null {
  if (task.audience !== "agent" || task.kind === "routine" || task.archivedAt !== null) {
    return null;
  }
  if (task.notBefore !== null && Date.parse(task.notBefore) > nowMs) return null;
  const onStatus = agents.filter(
    (agent) => agentWorks(agent) && startsOnStatus(agent, task.status),
  );
  if (onStatus.length === 0) return null;
  if (agents.some((agent) => startsForTask(agent, task, nowMs))) return null;
  return `No enabled worker starts on "${task.status}" with these tags, so this task will wait. Pick a worker, or change the status or tags.`;
}

/**
 * Triggers only decide whether a run starts. A started run lives until it
 * finishes, releases its claim, or is stopped; the task's status and tags may
 * change underneath it, for example when several agents work on one task.
 */
export function continuesTaskAgentRun(agent: TaskAgent, task: Task): boolean {
  return agentWorks(agent) && task.archivedAt === null;
}

type StopReason =
  | "released"
  | "stop-requested"
  | "session-stopped"
  | "turn-interrupted"
  | "task-archived"
  | "task-deleted"
  | "agent-disabled"
  | "agent-archived"
  | "agent-deleted";

const STOP_REASON_CODES = {
  released: "released",
  "stop-requested": "stop_requested",
  "session-stopped": "session_stopped",
  "turn-interrupted": "turn_interrupted",
  "task-archived": "task_archived",
  "task-deleted": "task_deleted",
  "agent-disabled": "agent_disabled",
  "agent-archived": "agent_archived",
  "agent-deleted": "agent_deleted",
} as const satisfies Record<StopReason, AgentRunReasonCode>;

/** Why an active run must end now, or null while it may continue. */
function endingStopReason(agent: TaskAgent | null, task: Task | null): StopReason | null {
  if (task === null) return "task-deleted";
  if (agent === null) return "agent-deleted";
  if (agent.archivedAt !== null) return "agent-archived";
  if (!agent.enabled) return "agent-disabled";
  return continuesTaskAgentRun(agent, task) ? null : "task-archived";
}

/**
 * A task-state agent runs again on a task only after a trigger-relevant change
 * made after its previous run ended, or after the agent itself was edited.
 */
export function runsAgain(agent: TaskAgent, task: Task, latestRun: TaskAgentRun): boolean {
  return (
    Date.parse(task.triggerChangedAt) > Date.parse(latestRun.completedAt ?? latestRun.startedAt) ||
    Date.parse(agent.updatedAt) > Date.parse(latestRun.startedAt)
  );
}

/** The first message of a task-agent run; it identifies the v2 run that run started. */
export function taskAgentRunMessageId(runId: TaskAgentRunId): MessageId {
  return MessageId.make(`task-agent-message:${runId}`);
}

function iso(value: DateTime.DateTime): string {
  return DateTime.formatIso(DateTime.toUtc(value));
}

/**
 * What a task-agent run's v2 thread says about the run: the v2 runs from the
 * one its first message started, newest last.
 */
type ThreadRunState =
  | { readonly type: "missing-thread" }
  | { readonly type: "not-started" }
  | { readonly type: "active" }
  | {
      readonly type: "ended";
      readonly latest: OrchestrationV2Run;
      /** Every v2 run of the task-agent run, `latest` included, oldest first. */
      readonly owned: ReadonlyArray<OrchestrationV2Run>;
    };

/**
 * The v2 run a task-agent run started with: the one its first message started.
 * A continuation that a person's message started has no message of its own; it
 * starts at that person's v2 run, whose requestedAt is its startedAt.
 */
function startingV2Run(
  runs: ReadonlyArray<OrchestrationV2Run>,
  run: Pick<TaskAgentRun, "id" | "startedAt" | "continuesRunId">,
): OrchestrationV2Run | undefined {
  const startMessageId = taskAgentRunMessageId(run.id);
  const started = runs.find((candidate) => candidate.userMessageId === startMessageId);
  if (started !== undefined || run.continuesRunId === null) return started;
  const startedAtMs = Date.parse(run.startedAt);
  return runs
    .filter((candidate) => DateTime.toEpochMillis(candidate.requestedAt) >= startedAtMs)
    .toSorted((left, right) => left.ordinal - right.ordinal)[0];
}

function threadRunState(
  runs: ReadonlyArray<OrchestrationV2Run>,
  run: Pick<TaskAgentRun, "id" | "startedAt" | "continuesRunId">,
): ThreadRunState {
  const start = startingV2Run(runs, run);
  if (start === undefined) return { type: "not-started" };
  const owned = runs
    .filter((run) => run.ordinal >= start.ordinal)
    .toSorted((left, right) => left.ordinal - right.ordinal);
  if (owned.some((run) => isActiveRun(run) || run.status === "queued")) return { type: "active" };
  return { type: "ended", latest: owned[owned.length - 1] ?? start, owned };
}

/**
 * The agents these v2 runs started with `delegate_task`, here or in a linked
 * environment, whose results still wake the thread: `working` ones run, and
 * `owed` ones finished but their wake has not reached the thread yet. A Stop, a
 * cancel or a result the agent already read leaves no wake to wait for.
 */
function openDelegates(
  runs: ReadonlyArray<OrchestrationV2Run>,
  subagents: ReadonlyArray<OrchestrationV2Subagent>,
): {
  readonly working: ReadonlyArray<OrchestrationV2Subagent>;
  readonly owed: ReadonlyArray<OrchestrationV2Subagent>;
} {
  const waking = new Set(
    runs
      .filter(
        (run) =>
          run.status !== "rolled_back" &&
          (run.delegatedCompletion?.disposition ?? "open") === "open",
      )
      .map((run) => run.id),
  );
  const open = subagents.filter((delegate) => {
    const delivery = delegate.completionDelivery?.state;
    return (
      delegate.origin === "app_owned" &&
      delegate.runId !== null &&
      waking.has(delegate.runId) &&
      delivery !== "acknowledged" &&
      delivery !== "delivered" &&
      delivery !== "disposed"
    );
  });
  return {
    working: open.filter((delegate) => isOrchestrationV2WorkActive(delegate.status)),
    owed: open.filter(
      (delegate) =>
        !isOrchestrationV2WorkActive(delegate.status) && delegate.completionDelivery !== undefined,
    ),
  };
}

const make = Effect.gen(function* () {
  const repository = yield* TaskRepository;
  const promptSettings = yield* TaskPromptSettingsStore;
  const threads = yield* ThreadManagementService;
  const projects = yield* ProjectStoreV2;
  const crypto = yield* SecureRandom.SecureRandom;
  const sql = yield* SqlClient.SqlClient;
  const waits = yield* TaskAgentRunWaits;
  const remoteRuns = yield* RemoteTaskAgentRuns;
  const scope = yield* Effect.scope;
  const recordFirstUse = yield* makeFirstUseRecorder;
  const recordRunFinished = yield* makeAgentRunFinishedRecorder(repository);
  const jobs = yield* Queue.bounded<ReconciliationJob>(RECONCILIATION_QUEUE_CAPACITY);

  /**
   * The global task texts plus the task's project additions. A deleted
   * project's texts are ignored.
   */
  const runPromptSettings = Effect.fn("TaskAgentService.runPromptSettings")(function* (task: Task) {
    const global = yield* promptSettings.get;
    const project = yield* promptSettings.getProject(task.projectId);
    if (!project.settings.taskExecution.trim()) return global;
    const shell = yield* projects.getShell(task.projectId).pipe(Effect.orElseSucceed(Option.none));
    return Option.isSome(shell)
      ? composeTaskPromptSettings(global, {
          title: shell.value.title,
          settings: project.settings,
        })
      : global;
  });

  /** The thread's runs; None when the v2 thread does not exist (yet). */
  const readThreadRuns = (threadId: ThreadId) =>
    threads.getThreadRecords(threadId, ["runs"]).pipe(
      Effect.map((records) =>
        records.thread.deletedAt === null ? Option.some(records) : Option.none(),
      ),
      Effect.orElseSucceed(() => Option.none()),
    );

  /** The provider's own words for why the thread's latest run failed, if any. */
  const threadLastError = (threadId: ThreadId) =>
    threads.getThreadShell(threadId).pipe(
      Effect.map((shell) => shell?.lastError?.trim() || null),
      Effect.orElseSucceed(() => null),
    );

  const scheduleTaskChanged = (input: TaskChangedInput) =>
    Queue.offer(jobs, { type: "task", input }).pipe(Effect.asVoid);
  const consumeResult = makeTaskAgentResultConsumer({
    repository,
    scheduleTaskChanged,
    recordRunFinished,
  });

  const randomId = (prefix: string) =>
    crypto.uuidV4().pipe(Effect.map((uuid) => `${prefix}-${uuid}`));
  const now = Effect.map(DateTime.now, DateTime.formatIso);
  const appendEvent = Effect.fn("TaskAgentService.appendEvent")(
    function* (task: Task, kind: string, payload: unknown, id?: TaskEventId) {
      yield* repository.appendEvent({
        id: id ?? TaskEventId.make(yield* randomId("task-event")),
        taskId: task.id,
        kind,
        payload,
        createdAt: yield* now,
      });
    },
    (effect, task, kind) =>
      effect.pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Failed to append task lifecycle event", {
            taskId: task.id,
            kind,
            cause,
          }),
        ),
      ),
  );
  // Finalizing a run and continuing it share its thread: one at a time per
  // thread, so a finalizer cannot touch a continuation that started meanwhile.
  // Not reentrant: never call finalizeRun or messageRun while holding it.
  const threadLocks = new Map<ThreadId, Semaphore.Semaphore>();
  const withThreadLock = <A, E, R>(threadId: ThreadId, effect: Effect.Effect<A, E, R>) => {
    let lock = threadLocks.get(threadId);
    if (lock === undefined) {
      lock = Semaphore.makeUnsafe(1);
      threadLocks.set(threadId, lock);
    }
    return lock.withPermits(1)(effect);
  };

  /**
   * Interrupts the thread's active v2 run, if any, and keeps open delegates
   * from waking the ended run's agent later. With `stopDelegates` the thread is
   * stopped as its Stop button does, so they end too; otherwise they work on.
   */
  const interruptThread = Effect.fn("TaskAgentService.interruptThread")(function* (
    threadId: ThreadId,
    reason: string,
    stopDelegates: boolean,
  ) {
    if (Option.isNone(yield* readThreadRuns(threadId))) return;
    const { runs, subagents } = yield* threads.getThreadRecords(threadId, ["runs", "subagents"]);
    const { working, owed } = openDelegates(runs, subagents);
    const open = [...working, ...owed];
    if (stopDelegates && open.length > 0) {
      yield* threads.dispatch({
        type: "thread.stop",
        commandId: CommandId.make(yield* randomId("task-agent-stop")),
        threadId,
        reason,
      });
      return;
    }
    for (const { id } of open) {
      yield* threads
        .dispatch({
          type: "delegated_task.completion-delivery.dispose",
          commandId: CommandId.make(yield* randomId("task-agent-dispose-wake")),
          parentThreadId: threadId,
          taskId: id,
        })
        .pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("Failed to cancel a delegate's wake of an ended run", {
              threadId,
              delegatedTaskId: id,
              cause,
            }),
          ),
        );
    }
    // Read after the wakes are off, so one that started meanwhile is interrupted.
    const records = yield* readThreadRuns(threadId);
    if (Option.isNone(records) || !records.value.runs.some(isActiveRun)) return;
    yield* threads.interruptThread({
      projectId: records.value.thread.projectId,
      commandId: CommandId.make(yield* randomId("task-agent-interrupt")),
      threadId,
      reason,
    });
  });

  /**
   * Releases the provider sessions of an ended task-agent run's thread now
   * instead of after the provider idle timeout, so a finished run keeps no
   * provider process. The orchestrator refuses while the thread still has
   * active, queued or blocked work, and changes nothing else on the thread. A
   * later message (a continuation) attaches a session again.
   */
  const releaseEndedRunSessions = Effect.fn("TaskAgentService.releaseEndedRunSessions")(
    function* (threadId: ThreadId) {
      yield* threads.dispatch({
        type: "thread.provider-sessions.release-idle",
        commandId: CommandId.make(yield* randomId("task-agent-session-release")),
        threadId,
        reason: "Task-agent run ended.",
      });
    },
    (effect, threadId) =>
      effect.pipe(
        Effect.catchCause((cause) =>
          Effect.logDebug("Task-agent provider sessions not released", { threadId, cause }),
        ),
      ),
  );

  /** A line in the task's history about a run's linked computer. */
  const noteRemote = Effect.fn("TaskAgentService.noteRemote")(function* (
    run: TaskAgentRun,
    note: { readonly kind: string; readonly id?: string; readonly details?: object },
    words: (names: { readonly worker: string; readonly computer: string }) => string,
  ) {
    const task = Option.getOrNull(yield* repository.getById({ id: run.taskId }));
    if (task === null || run.remoteEnvironmentId === null) return;
    const agent = Option.getOrNull(yield* repository.getAgentById({ id: run.agentId }));
    const computer = yield* computerName(run.remoteEnvironmentId);
    yield* appendEvent(
      task,
      note.kind,
      {
        text: words({ worker: agent?.name ?? "The worker", computer }),
        agentId: run.agentId,
        agentRunId: run.id,
        computer,
        environmentId: run.remoteEnvironmentId,
        remoteThreadId: run.remoteThreadId,
        ...note.details,
      },
      note.id === undefined ? undefined : TaskEventId.make(`${run.id}:${note.id}`),
    );
  });

  const computerName = (environmentId: EnvironmentId) =>
    remoteRuns
      .computerName(environmentId)
      .pipe(Effect.map(Option.getOrElse(() => "the linked computer")));

  /** The chat a remote run works in, or null while its start is not confirmed. */
  const remoteTarget = (run: TaskAgentRun): RemoteRunTarget | null =>
    run.remoteEnvironmentId === null || run.remoteThreadId === null
      ? null
      : {
          runId: run.id,
          environmentId: run.remoteEnvironmentId,
          threadId: run.remoteThreadId,
        };

  /** The chat of a start that was sent but not confirmed; null when it cannot be found any more. */
  const unconfirmedTarget = Effect.fn("TaskAgentService.unconfirmedTarget")(function* (
    run: TaskAgentRun & { readonly remoteEnvironmentId: EnvironmentId },
  ) {
    const { remoteEnvironmentId: environmentId, modelSelection } = run;
    if (run.continuesRunId !== null) {
      const previous = Option.getOrNull(
        yield* repository.getAgentRunById({ id: run.continuesRunId }),
      );
      return previous?.remoteThreadId == null
        ? null
        : { runId: run.id, environmentId, threadId: previous.remoteThreadId };
    }
    const task = Option.getOrNull(yield* repository.getById({ id: run.taskId }));
    if (task === null) return null;
    const threadId = yield* remoteRuns.unconfirmedChat({
      runId: run.id,
      environmentId,
      projectId: task.projectId,
      modelSelection,
    });
    return { runId: run.id, environmentId, threadId };
  });

  /**
   * Stops an ended run's chat on its linked computer if that is still owed; fails while that
   * computer cannot be reached.
   */
  const stopRemoteRun = Effect.fn("TaskAgentService.stopRemoteRun")(function* (id: TaskAgentRunId) {
    const run = Option.getOrNull(yield* repository.getAgentRunById({ id }));
    if (run === null || run.remoteStop == null || run.remoteEnvironmentId === null) return;
    const { remoteEnvironmentId, remoteStop } = run;
    const refusal = yield* Effect.gen(function* () {
      const target =
        remoteTarget(run) ?? (yield* unconfirmedTarget({ ...run, remoteEnvironmentId }));
      if (target !== null) yield* remoteRuns.stop(target);
      return null;
    }).pipe(
      Effect.catchTags({
        RemoteComputerError: Effect.fn("TaskAgentService.remoteStopFailed")(function* (error) {
          if (error.final) return error.message;
          if (remoteStop === "requested") {
            yield* repository.recordRemoteStop({ id, taskId: run.taskId, stop: "unreachable" });
            yield* noteRemote(
              run,
              { kind: "task.agent-stop-pending", id: "stop-pending" },
              ({ worker, computer }) =>
                `${computer} can't be reached, so ${worker} may still be working there. It is stopped there as soon as ${computer} answers.`,
            );
          }
          return yield* error;
        }),
      }),
    );
    if (refusal !== null) {
      yield* noteRemote(
        run,
        { kind: "task.agent-stop-failed", id: "stop-failed" },
        ({ worker, computer }) =>
          `${worker} couldn't be stopped on ${computer} and may still be working there: ${refusal}`,
      );
    } else if (remoteStop === "unreachable") {
      yield* noteRemote(
        run,
        { kind: "task.agent-stopped-there", id: "stopped-there" },
        ({ worker, computer }) => `${computer} answers again. ${worker} is stopped there now.`,
      );
    }
    // Last, so an app that closes in between tells it again, under the same event id.
    yield* repository.recordRemoteStop({ id, taskId: run.taskId, stop: null });
  });

  /**
   * Repeats a look at a linked computer until it returns true. One that fails is made again,
   * after a wait that grows to a minute, unless `missed` says there is nothing left to do.
   */
  const untilDone = <E>(
    look: Effect.Effect<boolean, E>,
    missed: (cause: Cause.Cause<E>) => Effect.Effect<boolean>,
  ) => {
    let retryMs = waits.remoteRetryMs;
    return look.pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          retryMs = waits.remoteRetryMs;
        }),
      ),
      Effect.catchCauseIf(
        (cause) => !Cause.hasInterruptsOnly(cause),
        (cause) =>
          missed(cause).pipe(
            Effect.tap((done) => {
              const wait = Duration.millis(retryMs);
              retryMs = Math.min(retryMs * 2, REMOTE_RETRY_MAX_MS);
              return done ? Effect.void : Effect.sleep(wait);
            }),
          ),
      ),
      Effect.repeat({ while: (done) => !done }),
    );
  };

  /** The remote stops in progress; each settles after its first try. */
  const remoteStops = new Map<TaskAgentRunId, Deferred.Deferred<void>>();
  /** Stops a run's chat on its linked computer, now or whenever that computer answers again. */
  const followRemoteStop = (id: TaskAgentRunId) =>
    Effect.suspend(() => {
      if (remoteStops.has(id)) return Effect.void;
      const tried = Deferred.makeUnsafe<void>();
      remoteStops.set(id, tried);
      return untilDone(stopRemoteRun(id).pipe(Effect.as(true)), (cause) =>
        Effect.logInfo("A task-agent run is not stopped on its linked computer yet", {
          agentRunId: id,
          cause,
        }).pipe(Effect.andThen(Deferred.succeed(tried, undefined)), Effect.as(false)),
      ).pipe(
        Effect.ensuring(
          Effect.suspend(() => {
            remoteStops.delete(id);
            return Deferred.succeed(tried, undefined);
          }),
        ),
        Effect.forkIn(scope),
        Effect.asVoid,
      );
    });

  const finalizeRun = (input: {
    readonly run: {
      readonly id: TaskAgentRunId;
      readonly taskId: Task["id"];
      readonly threadId: ThreadId;
    };
    readonly finalizingStatus: string;
    readonly status: string;
    readonly reasonCode: AgentRunReasonCode;
    /** Interrupt the run's in-flight v2 work before recording the end. */
    readonly interrupt: boolean;
    /** Checked once nothing else can touch the run's chat; false leaves the run as it is. */
    readonly onlyIf?: () => boolean;
    readonly taskOutput?: string | null;
    readonly heldTaskStatus?: string;
    readonly events?: ReadonlyArray<{
      readonly id: TaskEventId;
      readonly taskId: Task["id"];
      readonly kind: string;
      readonly payload: unknown;
      readonly createdAt: string;
    }>;
  }) =>
    withThreadLock(
      input.run.threadId,
      Effect.gen(function* () {
        if (input.onlyIf?.() === false) return false;
        const timestamp = yield* now;
        const claimed = yield* repository.claimAgentRunFinalization({
          id: input.run.id,
          finalizingStatus: input.finalizingStatus,
        });
        if (!claimed) return false;
        // The claim admits a second finalizer of the same kind (crash recovery). If
        // another one already finished this run, a continuation may own the thread
        // now, so its work must not be interrupted.
        const ownsThread = Effect.gen(function* () {
          const run = yield* repository.getAgentRunById({ id: input.run.id });
          if (Option.isNone(run) || run.value.completedAt !== null) return false;
          const active = yield* repository.findActiveAgentRunByThreadId({
            threadId: input.run.threadId,
          });
          return Option.isNone(active) || active.value.id === input.run.id;
        });
        if (!(yield* ownsThread)) return false;
        if (input.interrupt) {
          if (yield* repository.requestRemoteStop({ id: input.run.id }))
            yield* followRemoteStop(input.run.id);
          yield* interruptThread(
            input.run.threadId,
            taskAgentRunEndInterruptReason(input.status),
            input.status === "stopped",
          ).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("Failed to interrupt a finishing task-agent run", {
                agentRunId: input.run.id,
                cause,
              }),
            ),
          );
        }
        return yield* repository.finalizeAgentRun({
          id: input.run.id,
          finalizingStatus: input.finalizingStatus,
          status: input.status,
          completedAt: timestamp,
          taskId: input.run.taskId,
          ...(input.taskOutput !== undefined ? { taskOutput: input.taskOutput } : {}),
          ...(input.heldTaskStatus !== undefined ? { heldTaskStatus: input.heldTaskStatus } : {}),
          releaseAssignment: true,
          events: input.events ?? [],
        });
      }),
    ).pipe(
      // A run stopped mid-turn releases from its v2 run's terminal event instead.
      Effect.tap((finalized) =>
        finalized
          ? releaseEndedRunSessions(input.run.threadId).pipe(
              Effect.andThen(
                recordRunFinished({ runId: input.run.id, reasonCode: input.reasonCode }),
              ),
            )
          : Effect.void,
      ),
    );

  /** A released run finished its work; every other reason ends it as stopped. */
  const stopActiveRun = Effect.fn("TaskAgentService.stopActiveRun")(function* (
    run: {
      readonly id: TaskAgentRunId;
      readonly taskId: Task["id"];
      readonly agentId: TaskAgent["id"];
      readonly threadId: ThreadId;
    },
    reason: StopReason | null,
    onlyIf?: () => boolean,
  ) {
    const recordEvent = reason !== null && reason !== "released" && reason !== "task-deleted";
    return yield* finalizeRun({
      run,
      finalizingStatus: "finalizing:stopped",
      status: reason === "released" ? "completed" : "stopped",
      reasonCode: reason === null ? "finalization_resumed" : STOP_REASON_CODES[reason],
      interrupt: true,
      ...(onlyIf === undefined ? {} : { onlyIf }),
      events: recordEvent
        ? [
            {
              id: TaskEventId.make(`${run.id}:task-agent-stopped`),
              taskId: run.taskId,
              kind: "task.agent-stopped",
              payload: {
                agentId: run.agentId,
                agentRunId: run.id,
                threadId: run.threadId,
                reason,
              },
              createdAt: yield* now,
            },
          ]
        : [],
    });
  });

  /**
   * A run that released its task finished its work. A release to the Blocked
   * status reports a blocker instead: the run ends as blocked with a result
   * event, and agents waiting on blocked runs start.
   */
  const releaseRun = Effect.fn("TaskAgentService.releaseRun")(function* (
    run: {
      readonly id: TaskAgentRunId;
      readonly taskId: Task["id"];
      readonly agentId: TaskAgent["id"];
      readonly threadId: ThreadId;
    },
    task: Task,
  ) {
    if (!isBlockedTaskStatus(task.status)) return yield* stopActiveRun(run, "released");
    const summary =
      task.output?.trim().slice(0, RELEASE_SUMMARY_MAX_LENGTH) ||
      `Task agent set status "${task.status}".`;
    const finalized = yield* finalizeRun({
      run,
      finalizingStatus: "finalizing:stopped",
      status: "blocked",
      reasonCode: "released_blocked",
      interrupt: true,
      events: [
        {
          id: TaskEventId.make(`${run.id}:task-agent-result`),
          taskId: run.taskId,
          kind: "task.agent-result",
          payload: {
            source: "task_update",
            agentId: run.agentId,
            agentRunId: run.id,
            threadId: run.threadId,
            status: task.status,
            blocked: true,
            summary,
          },
          createdAt: yield* now,
        },
      ],
    });
    // Agents waiting on blocked runs start as they do for a result block,
    // within this run's modes (see startAgent).
    if (finalized) yield* scheduleRunFinished(task.id);
  });

  /** Lets agents waiting on run statuses see a run that just ended. */
  const scheduleRunFinished = (taskId: Task["id"]) =>
    repository.getById({ id: taskId }).pipe(
      Effect.flatMap((task) =>
        Option.isSome(task)
          ? scheduleTaskChanged({ task: task.value, reason: "run-finished" })
          : Effect.void,
      ),
      Effect.catchCause((cause) =>
        Effect.logWarning("Failed to schedule a finished task-agent run", {
          taskId,
          cause,
        }),
      ),
      // Detached: callers may run on the reconciliation fiber that drains this queue.
      Effect.forkDetach,
      Effect.asVoid,
    );

  const finishUnrecoverableRun = Effect.fn("TaskAgentService.finishUnrecoverableRun")(
    function* (input: {
      readonly run: TaskAgentRun;
      readonly task: Task | null;
      readonly status: "failed" | "interrupted";
      readonly reason: string;
      readonly reasonCode: AgentRunReasonCode;
      readonly interrupt: boolean;
      readonly onlyIf?: () => boolean;
      /** What the agent wrote last, kept in the task's output when its result could not be read. */
      readonly lastMessage?: string;
    }) {
      const timestamp = yield* now;
      // The caller may have read the task before a long wait for a linked computer.
      const task =
        input.task === null
          ? null
          : Option.getOrNull(yield* repository.getById({ id: input.task.id }));
      const workflowVersion = yield* repository.workflowVersion();
      const hints = taskAgentRunRecoveryHints(
        workflowVersion,
        input.run.remoteEnvironmentId === null ||
          (input.run.remoteThreadId !== null && input.reasonCode !== "thread_missing"),
      );
      let taskOutput: string | null | undefined;
      const events = [];
      if (task !== null) {
        const recovery = hints.agent;
        const recoveryNote = `Run ${input.status === "failed" ? "failed" : "was interrupted"}: ${input.reason} ${hints.person} (run ${input.run.id})`;
        const output =
          input.lastMessage === undefined
            ? task.output
            : appendToOutput(task.output, input.lastMessage);
        taskOutput = appendToOutput(output, recoveryNote);
        events.push({
          id: TaskEventId.make(`${input.run.id}:task-agent-${input.status}`),
          taskId: task.id,
          kind: `task.agent-${input.status}`,
          payload: {
            agentId: input.run.agentId,
            agentRunId: input.run.id,
            threadId: input.run.threadId,
            reason: input.reason,
            recovery,
          },
          createdAt: timestamp,
        });
      }
      const marksFailed =
        marksCrashedRunsFailed(workflowVersion) &&
        !(
          input.run.remoteEnvironmentId !== null &&
          task !== null &&
          (yield* statusSetDuringRemoteRun(repository, task, input.run.startedAt))
        );
      const finalized = yield* finalizeRun({
        run: input.run,
        finalizingStatus: `finalizing:${input.status}`,
        status: input.status,
        reasonCode: input.reasonCode,
        interrupt: input.interrupt,
        ...(input.onlyIf === undefined ? {} : { onlyIf: input.onlyIf }),
        ...(taskOutput !== undefined ? { taskOutput } : {}),
        ...(marksFailed ? { heldTaskStatus: FAILED_TASK_STATUS } : {}),
        events,
      });
      if (finalized && task !== null) yield* scheduleRunFinished(task.id);
    },
  );

  /**
   * When each open delegate in a linked environment was last heard from, by the
   * link's own record: a delegate's follower calls there all the time, and every
   * answer moves `last_reached_at`.
   */
  const remoteContacts = new Map<NodeId, { readonly reachedAt: string | null; passes: number }>();

  /**
   * Fails delegates whose linked environment has not answered for too long. The
   * follower retries an unreachable machine forever; the failure wakes the
   * worker as any other result does, so it can still report.
   */
  const failUnreachableDelegates = Effect.fn("TaskAgentService.failUnreachableDelegates")(
    function* (threadId: ThreadId, working: ReadonlyArray<OrchestrationV2Subagent>) {
      if (!working.some((delegate) => delegate.remoteChild !== undefined)) return;
      const links = yield* sql<{
        readonly environment_id: string;
        readonly last_reached_at: string | null;
      }>`SELECT environment_id, last_reached_at FROM peer_environment_links`;
      for (const { id, remoteChild } of working) {
        if (remoteChild === undefined) continue;
        const reachedAt =
          links.find((link) => link.environment_id === remoteChild.environmentId)
            ?.last_reached_at ?? null;
        const contact = remoteContacts.get(id);
        if (contact === undefined || contact.reachedAt !== reachedAt) {
          remoteContacts.set(id, { reachedAt, passes: 0 });
          continue;
        }
        contact.passes += 1;
        if (contact.passes < waits.unreachablePasses) continue;
        yield* threads.dispatch({
          type: "delegated_task.remote.complete",
          commandId: CommandId.make(yield* randomId("task-agent-delegate-unreachable")),
          parentThreadId: threadId,
          taskId: id,
          status: "failed",
          result: `${remoteChild.label} stopped answering, so this agent's result never arrived. It may still be working there in thread ${remoteChild.threadId}.`,
        });
      }
    },
  );

  // Wakes that a server going down cut off are sent again after it starts.
  let reconcilingSince: string | null = null;

  /** Whether an ended turn's delegates still work, or owe a wake that is on its way. */
  const waitsForDelegates = Effect.fn("TaskAgentService.waitsForDelegates")(function* (input: {
    readonly threadId: ThreadId;
    readonly state: Extract<ThreadRunState, { readonly type: "ended" }>;
    readonly subagents: ReadonlyArray<OrchestrationV2Subagent>;
    readonly timestamp: string;
  }) {
    const { working, owed } = openDelegates(input.state.owned, input.subagents);
    if (working.length > 0) {
      yield* failUnreachableDelegates(input.threadId, working);
      return true;
    }
    for (const { id } of input.subagents) remoteContacts.delete(id);
    if (owed.length === 0) return false;
    const { completedAt } = input.state.latest;
    const since = Math.max(
      Date.parse(reconcilingSince ?? input.timestamp),
      completedAt === null ? 0 : DateTime.toEpochMillis(completedAt),
      ...owed.map((delegate) => DateTime.toEpochMillis(delegate.updatedAt)),
    );
    return Date.parse(input.timestamp) - since <= waits.resultGraceMs;
  });

  /**
   * Consumes the newest result the worker printed in an earlier turn, which was
   * held because a delegate was still working and could change the outcome.
   */
  const consumeHeldResult = Effect.fn("TaskAgentService.consumeHeldResult")(function* (
    threadId: ThreadId,
    owned: ReadonlyArray<OrchestrationV2Run>,
    timestamp: string,
  ) {
    const runIds = owned.filter((run) => run.status === "completed").map((run) => run.id);
    const { messages } = yield* threads.getThreadRecords(threadId, ["messages"], {
      messageRoles: ["assistant"],
      messageRunIds: runIds,
    });
    for (const runId of runIds.toReversed()) {
      const reply = latestFinalizedAssistantMessage(
        messages.filter((message) => message.runId === runId),
      );
      if (
        reply !== undefined &&
        // The run ends now, not when it printed the block.
        (yield* consumeResult({ threadId, markdown: reply.text, createdAt: timestamp }))
      )
        return true;
    }
    return false;
  });

  /** What the task's agents and history say as a run starts; read after the run holds its task. */
  const recentTaskEvents = (task: Task) =>
    repository
      .events({ taskId: task.id, limit: RECENT_EVENTS_READ_LIMIT })
      .pipe(Effect.map(({ events }) => events));

  /** What one follower of a remote run remembers between its looks at the linked computer. */
  interface RemoteProgress {
    questions: Parameters<typeof remoteRuns.wait>[1];
    startsAnswered: number;
    /** The last turn there that ended without a result, once it had its grace period. */
    settledTurn: string | null;
    /** Since when the computer did not answer, and when it was last asked. */
    missed: { readonly since: string; readonly at: number } | null;
  }

  /** The computer answered: a loss of contact the task's history told about is over. */
  const remoteAnswered = Effect.fn("TaskAgentService.remoteAnswered")(function* (
    run: TaskAgentRun,
    progress: RemoteProgress,
  ) {
    const lostAt = run.remoteContactLostAt ?? null;
    if (progress.missed === null && lostAt === null) return;
    yield* repository.recordRemoteContact({ id: run.id, taskId: run.taskId, lostAt: null });
    progress.missed = null;
    if (lostAt === null) return;
    yield* noteRemote(
      run,
      {
        kind: "task.agent-contact-restored",
        id: `contact-restored:${lostAt}`,
        details: { since: lostAt },
      },
      ({ computer }) => `${computer} answers again. It couldn't be reached since ${lostAt}.`,
    );
  });

  /**
   * The computer did not answer. The run goes on there, so it goes on here too, until the
   * computer was away for a whole day; true when that ended the run.
   */
  const remoteMissed = Effect.fn("TaskAgentService.remoteMissed")(function* (
    id: TaskAgentRunId,
    progress: RemoteProgress,
  ) {
    const run = Option.getOrNull(yield* repository.getAgentRunById({ id }));
    if (run === null || run.completedAt !== null) return true;
    const timestamp = yield* now;
    const at = Date.parse(timestamp);
    const announced = run.remoteContactLostAt ?? null;
    const { since, at: askedAt } = progress.missed ?? { since: announced ?? timestamp, at };
    progress.missed = { since, at };
    const awayMs = yield* repository.addRemoteContactLoss({
      id,
      ms: Math.min(Math.max(0, at - askedAt), REMOTE_LOOK_MAX_MS),
    });
    if (awayMs >= waits.remoteGiveUpMs) {
      const computer = yield* computerName(run.remoteEnvironmentId!);
      yield* finishUnrecoverableRun({
        run,
        task: Option.getOrNull(yield* repository.getById({ id: run.taskId })),
        status: "failed",
        reason: `${computer} couldn't be reached for 24 hours (since ${since}), so this run was given up. If it still works there, it is stopped as soon as ${computer} answers.`,
        reasonCode: "computer_unreachable",
        interrupt: true,
      });
      return true;
    }
    if (announced === null && awayMs >= waits.remoteLostMs) {
      yield* repository.recordRemoteContact({ id, taskId: run.taskId, lostAt: since });
      yield* noteRemote(
        run,
        { kind: "task.agent-contact-lost", id: `contact-lost:${since}`, details: { since } },
        ({ worker, computer }) =>
          run.remoteThreadId === null
            ? `Can't reach ${computer} since ${since}. ${worker} starts there once it answers.`
            : `Can't reach ${computer} since ${since}. ${worker} may go on working there, and the result is picked up once ${computer} answers.`,
      );
    }
    return false;
  });

  const startRemoteRun = Effect.fn("TaskAgentService.startRemoteRun")(function* (
    run: TaskAgentRun & { readonly remoteEnvironmentId: EnvironmentId },
    task: Task,
    agent: TaskAgent,
    progress: RemoteProgress,
  ) {
    const computer = yield* computerName(run.remoteEnvironmentId);
    const triggerRun =
      run.triggerRunId === null
        ? null
        : Option.getOrNull(yield* repository.getAgentRunById({ id: run.triggerRunId }));
    const triggerAgent =
      triggerRun === null
        ? null
        : Option.getOrNull(yield* repository.getAgentById({ id: triggerRun.agentId }));
    const previousRun = (yield* repository.searchAgentRuns({
      taskId: task.id,
      agentId: agent.id,
      limit: 2,
    })).find(({ id }) => id !== run.id);
    const modes = agentRunModes(agent.config);
    const sending = repository.recordRemoteStartSent({ id: run.id }).pipe(
      Effect.mapError(
        ({ message }) => new RemoteComputerError({ message, final: false, answered: false }),
      ),
      Effect.filterOrFail(
        (active) => active,
        () =>
          new RemoteComputerError({
            message: "the run ended here first.",
            final: true,
            answered: true,
          }),
      ),
      Effect.asVoid,
    );
    /** Writes the message that continues an ended run in its chat there. */
    const continueThere = Effect.fn("TaskAgentService.continueThere")(function* (
      continuesRunId: TaskAgentRunId,
    ) {
      const message = yield* repository.remoteStartMessage({ id: run.id });
      const ended = Option.getOrNull(yield* repository.getAgentRunById({ id: continuesRunId }));
      if (message === null || ended?.remoteThreadId == null)
        return yield* new RemoteComputerError({
          message: "its chat there is no longer known.",
          final: true,
          answered: true,
        });
      // A stop still owed to the ended run would otherwise end this one later.
      yield* stopRemoteRun(ended.id);
      yield* sending;
      yield* remoteRuns.send(
        {
          runId: run.id,
          environmentId: run.remoteEnvironmentId,
          threadId: ended.remoteThreadId,
        },
        remoteContinuation({ task, previousRun: ended, message }),
        "continue",
      );
      return ended.remoteThreadId;
    });
    const starting =
      run.continuesRunId !== null
        ? continueThere(run.continuesRunId)
        : remoteRuns.launch({
            runId: run.id,
            environmentId: run.remoteEnvironmentId,
            projectId: task.projectId,
            title: `${agent.name}: ${task.title}`,
            modelSelection: run.modelSelection,
            modes,
            message: remotePrompt({
              agent,
              task,
              settings: yield* runPromptSettings(task),
              computer,
              machineNote: yield* repository.getMachineNote(run.remoteEnvironmentId),
              trigger:
                triggerRun === null
                  ? null
                  : { run: triggerRun, agentName: triggerAgent?.name ?? null, reason: null },
              events: yield* recentTaskEvents(task),
              previousRun: previousRun ?? null,
            }),
            sending,
          });
    const launched = yield* starting.pipe(
      Effect.map((threadId) => ({ threadId }) as const),
      Effect.catchTags({
        RemoteComputerError: (error) => {
          if (error.answered) progress.startsAnswered += 1;
          return error.final || progress.startsAnswered >= REMOTE_START_ATTEMPTS
            ? Effect.succeed({ refusal: error.message } as const)
            : Effect.fail(error);
        },
      }),
    );
    yield* remoteAnswered(run, progress);
    if ("refusal" in launched) {
      yield* finishUnrecoverableRun({
        run,
        task,
        status: "failed",
        reason: `Couldn't ${run.continuesRunId === null ? "start" : "continue"} ${agent.name} on ${computer}: ${launched.refusal}`,
        reasonCode: "startup_failed",
        interrupt: false,
      });
      return;
    }
    // A run another agent's outcome started leaves the task's status alone, as it does here.
    const movesTask =
      run.triggerRunId === null && !sameTaskStatus(task.status, RESUMED_TASK_STATUS);
    const recorded = yield* repository.recordRemoteStart({
      id: run.id,
      taskId: task.id,
      remoteThreadId: launched.threadId,
      taskStatus: movesTask ? { from: task.status, to: RESUMED_TASK_STATUS } : null,
      at: yield* now,
    });
    if (!recorded) {
      // Ended here while it started there.
      if (yield* repository.requestRemoteStop({ id: run.id })) yield* followRemoteStop(run.id);
      return;
    }
    yield* appendEvent(task, "task.agent-started", {
      agentId: agent.id,
      agentRunId: run.id,
      threadId: run.threadId,
      environmentId: run.remoteEnvironmentId,
      remoteThreadId: launched.threadId,
      computer,
      role: agent.config.role,
      ...(run.triggerRunId !== null ? { triggerRunId: run.triggerRunId } : {}),
      ...(run.continuesRunId !== null ? { continuesRunId: run.continuesRunId } : {}),
    });
    yield* recordFirstUse("app.first_agent_run");
    const started = Option.getOrNull(yield* repository.getById({ id: task.id }));
    if (started !== null && !sameTaskStatus(started.status, task.status)) {
      yield* scheduleTaskChanged({ task: started, reason: "updated", startCeiling: modes });
    }
  });

  /** How many messages from here each active remote run got. */
  const remoteMessages = new Map<TaskAgentRunId, number>();

  /** One look at a remote run; true once nothing is left to follow. */
  const stepRemoteRun = Effect.fn("TaskAgentService.stepRemoteRun")(function* (
    id: TaskAgentRunId,
    progress: RemoteProgress,
  ) {
    const run = Option.getOrNull(yield* repository.getAgentRunById({ id }));
    if (run === null || run.completedAt !== null || run.remoteEnvironmentId === null) return true;
    const task = Option.getOrNull(yield* repository.getById({ id: run.taskId }));
    const agent = Option.getOrNull(yield* repository.getAgentById({ id: run.agentId }));
    // The reconciliation pass ends these and finishes ends that were cut off.
    if (
      task === null ||
      agent === null ||
      endingStopReason(agent, task) !== null ||
      (run.status.startsWith("finalizing:") && run.status !== "finalizing:result")
    )
      return true;
    const target = remoteTarget(run);
    if (target === null) {
      yield* startRemoteRun(
        { ...run, remoteEnvironmentId: run.remoteEnvironmentId },
        task,
        agent,
        progress,
      );
      return false;
    }
    // A message sent meanwhile made a turn this look may not have seen: it decides nothing then.
    const messages = remoteMessages.get(id) ?? 0;
    const unwritten = () => (remoteMessages.get(id) ?? 0) === messages;
    const fail = (reason: string, reasonCode: AgentRunReasonCode, lastMessage?: string) =>
      finishUnrecoverableRun({
        run,
        task,
        status: "failed",
        reason,
        reasonCode,
        interrupt: false,
        onlyIf: unwritten,
        ...(lastMessage !== undefined ? { lastMessage } : {}),
      });
    const looked = yield* Effect.gen(function* () {
      const state = yield* remoteRuns.wait(target, progress.questions);
      if (state.type === "working") return state;
      const replies = yield* remoteRuns.replies(target);
      const failure =
        state.status === "failed" ? yield* remoteRuns.failure(target, state.turnId) : null;
      return { ...state, replies, failure };
    }).pipe(
      Effect.catchTags({
        RemoteComputerError: (error) =>
          error.final
            ? Effect.succeed({ type: "gone", message: error.message } as const)
            : Effect.fail(error),
      }),
    );
    if (looked.type === "gone") {
      yield* fail(
        `Lost ${agent.name}'s run on the linked computer: ${looked.message}`,
        "thread_missing",
      );
      return false;
    }
    yield* remoteAnswered(run, progress);
    if (looked.type === "working") {
      const { questions, waitingFor } = looked;
      progress.questions = questions;
      if (waitingFor === (run.remoteWaitingFor ?? null)) return false;
      yield* repository.recordRemoteWait({ id, taskId: run.taskId, waitingFor });
      if (waitingFor !== null)
        yield* noteRemote(
          run,
          { kind: "task.agent-waiting", details: { waitingFor, requestIds: questions } },
          ({ worker, computer }) =>
            waitingFor === "approval"
              ? `${worker} waits for an approval on ${computer}. Decide it in the run's chat there.`
              : `${worker} has a question on ${computer}. Answer it in the run's chat there.`,
        );
      return false;
    }
    const { replies, failure } = looked;
    if (looked.status === "failed") {
      yield* fail(
        failure === null
          ? `${agent.name} stopped working on this task with an error it didn't explain.`
          : `${agent.name} stopped working on this task: ${failure}`,
        "provider_failed",
      );
      return false;
    }
    const consume = Effect.fn("TaskAgentService.consumeRemoteReply")(function* (markdown: string) {
      const result = {
        threadId: run.threadId,
        markdown,
        createdAt: yield* now,
        ...(run.triggerRunId === null
          ? { statusWhenMissing: statusForPerson(yield* repository.workflowVersion()) }
          : {}),
      };
      return yield* withThreadLock(
        run.threadId,
        Effect.suspend(() => (unwritten() ? consumeResult(result) : Effect.succeed(true))),
      );
    });
    if (looked.status === "completed") {
      const answer = replies.find(({ turnId }) => turnId === looked.turnId);
      if (answer !== undefined && (yield* consume(answer.text))) return false;
    }
    // A person may still continue the chat there, as they may here.
    if (progress.settledTurn !== looked.turnId) {
      progress.settledTurn = looked.turnId;
      yield* Effect.sleep(Duration.millis(waits.resultGraceMs));
      return false;
    }
    if (looked.status === "interrupted") {
      yield* stopActiveRun(run, "turn-interrupted", unwritten);
      return false;
    }
    // A result reported before the work it delegated woke it again still counts.
    for (const { text } of replies) if (yield* consume(text)) return false;
    const lastMessage = replies.find(({ text }) => text.trim() !== "")?.text.trim();
    yield* fail(
      lastMessage === undefined
        ? `${agent.name} finished its turn but didn't report a result. Open the run to see what it did, then retry.`
        : `${agent.name} finished its turn but didn't report a result that could be read. Its last message is in the task's output.`,
      "no_result",
      lastMessage,
    );
    return false;
  });

  const remoteFollowers = new Set<TaskAgentRunId>();
  /**
   * Starts and follows a run on its linked computer until it ends here, at most once per run.
   * What it must remember across a restart of either computer is stored with the run.
   */
  const followRemoteRun = (id: TaskAgentRunId) =>
    Effect.suspend(() => {
      if (remoteFollowers.has(id)) return Effect.void;
      remoteFollowers.add(id);
      const progress: RemoteProgress = {
        questions: [],
        startsAnswered: 0,
        settledTurn: null,
        missed: null,
      };
      return untilDone(stepRemoteRun(id, progress), (cause) =>
        Effect.logInfo("A look at a task-agent run's linked computer failed; asking again", {
          agentRunId: id,
          cause,
        }).pipe(
          Effect.andThen(
            isRemoteComputerError(Cause.squash(cause))
              ? remoteMissed(id, progress)
              : Effect.succeed(false),
          ),
          Effect.catchCause((failed) =>
            Effect.logWarning("Failed to record a linked computer's absence", {
              agentRunId: id,
              cause: failed,
            }).pipe(Effect.as(false)),
          ),
        ),
      ).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            remoteFollowers.delete(id);
            remoteMessages.delete(id);
          }),
        ),
        Effect.forkIn(scope),
        Effect.asVoid,
      );
    });

  /**
   * Decides one active run from its v2 thread. Unlike V1, an in-flight v2 run
   * survives a restart (provider runtime recovery continues it), so startup no
   * longer interrupts running task agents.
   */
  const reconcileRun = Effect.fn("TaskAgentService.reconcileRun")(
    function* (run: TaskAgentRun, timestamp: string) {
      reconcilingSince ??= timestamp;
      const taskOption = yield* repository.getById({ id: run.taskId });
      const agentOption = yield* repository.getAgentById({ id: run.agentId });
      const currentTask = Option.getOrNull(taskOption);
      // A "finalizing:result" run was left by a result finalization that did not
      // commit. It is decided like a running one below: its result is consumed
      // again, or it ends without one; any finalizer may take it over.
      if (run.status === "finalizing:stopped") {
        yield* stopActiveRun(run, null);
        return;
      }
      const stopReason = endingStopReason(
        Option.getOrNull(agentOption),
        Option.getOrNull(taskOption),
      );
      if (stopReason !== null) {
        yield* stopActiveRun(run, stopReason);
        return;
      }
      if (run.status === "finalizing:interrupted" || run.status === "finalizing:failed") {
        yield* finishUnrecoverableRun({
          run,
          task: currentTask,
          status: run.status === "finalizing:interrupted" ? "interrupted" : "failed",
          reason: RUN_CUT_OFF_REASON,
          reasonCode: "finalization_incomplete",
          interrupt: true,
        });
        return;
      }

      if (run.remoteEnvironmentId !== null) {
        yield* followRemoteRun(run.id);
        return;
      }

      const agentName = Option.isSome(agentOption) ? agentOption.value.name : "The agent";
      const records = yield* readThreadRuns(run.threadId);
      let state: ThreadRunState = Option.isNone(records)
        ? { type: "missing-thread" }
        : threadRunState(records.value.runs, run);
      let delegates: ReadonlyArray<OrchestrationV2Subagent> = [];
      let stoppedV2Runs: ReadonlySet<OrchestrationV2Run["id"] | null> = new Set();
      if (state.type === "ended") {
        const ownedIds = state.owned.map(({ id }) => id);
        // One snapshot, so a wake that starts meanwhile shows as a run or as owed.
        const { runs, subagents, turnItems } = yield* threads.getThreadRecords(
          run.threadId,
          ["runs", "subagents", "turnItems"],
          {
            subagentRunIds: ownedIds,
            turnItemRunIds: ownedIds,
            turnItemTypes: ["run_interrupt_request"],
          },
        );
        state = threadRunState(runs, run);
        delegates = subagents.filter((subagent) => subagent.origin === "app_owned");
        stoppedV2Runs = new Set(
          turnItems.filter((item) => item.status !== "cancelled").map((item) => item.runId),
        );
      }
      const runAgeMs = Date.parse(timestamp) - Date.parse(run.startedAt);
      switch (state.type) {
        case "active":
          return;
        case "missing-thread":
        case "not-started": {
          // startAgent persists the run before it creates the thread and sends
          // the first message, so a fresh run may not have a v2 run yet.
          if (runAgeMs <= PENDING_SESSION_START_TIMEOUT_MS) return;
          const startError =
            state.type === "missing-thread" ? null : yield* threadLastError(run.threadId);
          yield* finishUnrecoverableRun({
            run,
            task: currentTask,
            status: "failed",
            reason:
              state.type === "missing-thread"
                ? "The chat for this agent run is gone, so the run stopped. Retry the task to start a new run."
                : startError === null
                  ? `${agentName} didn't start in time. Its provider may be signed out, busy or offline. Check it in Settings, then retry.`
                  : `${agentName} didn't start: ${startError}`,
            reasonCode: state.type === "missing-thread" ? "thread_missing" : "start_timeout",
            interrupt: false,
          });
          return;
        }
        case "ended": {
          if (
            yield* waitsForDelegates({
              threadId: run.threadId,
              state,
              subagents: delegates,
              timestamp,
            })
          )
            return;
          const { latest, owned } = state;
          const endedAt = latest.completedAt === null ? timestamp : iso(latest.completedAt);
          const graceExpired = Date.parse(timestamp) - Date.parse(endedAt) > waits.resultGraceMs;
          // A Stop during the wait leaves the last turn completed and marks it, whichever
          // turn started the delegates. A turn after the Stop has no mark and counts.
          if (delegates.length > 0 && stoppedV2Runs.has(latest.id)) {
            if (graceExpired) yield* stopActiveRun(run, "turn-interrupted");
            return;
          }
          if (latest.status === "completed") {
            const reply = yield* threads.getThreadRecords(run.threadId, ["messages"], {
              messageRoles: ["assistant"],
              messageRunIds: [latest.id],
            });
            const message = latestFinalizedAssistantMessage(reply.messages);
            if (
              message !== undefined &&
              (yield* consumeResult({
                threadId: run.threadId,
                markdown: message.text,
                createdAt: iso(message.updatedAt),
              }))
            ) {
              return;
            }
            if (!graceExpired) return;
            const sinceStop = owned.slice(
              owned.findLastIndex(({ id }) => stoppedV2Runs.has(id)) + 1,
            );
            if (
              delegates.length > 0 &&
              (yield* consumeHeldResult(run.threadId, sinceStop, timestamp))
            )
              return;
            yield* finishUnrecoverableRun({
              run,
              task: currentTask,
              status: "failed",
              reason: `${agentName} finished its turn but didn't update the task or report a result. Open the run to see what it did, then retry.`,
              reasonCode: "no_result",
              interrupt: false,
            });
            return;
          }
          if (latest.status === "failed") {
            // The thread's last error is the provider's own explanation, such
            // as a usage limit with its reset time.
            const providerError = yield* threadLastError(run.threadId);
            yield* finishUnrecoverableRun({
              run,
              task: currentTask,
              status: "failed",
              reason:
                providerError === null
                  ? `${agentName} stopped working on this task with an error it didn't explain.`
                  : `${agentName} stopped working on this task: ${providerError}`,
              reasonCode: "provider_failed",
              interrupt: false,
            });
            return;
          }
          // Interrupted, cancelled or rolled back: a person may still continue
          // the thread within the grace period.
          if (graceExpired) yield* stopActiveRun(run, "turn-interrupted");
          return;
        }
      }
    },
    (effect, run) =>
      effect.pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Failed to reconcile active task-agent run", {
            agentRunId: run.id,
            cause,
          }),
        ),
      ),
  );

  const reconcileActiveRuns = Effect.gen(function* () {
    const activeRuns = yield* repository.listAllActiveAgentRuns();
    const timestamp = yield* now;
    yield* Effect.forEach(
      activeRuns,
      (run) =>
        reconcileRun(run, timestamp).pipe(
          // A result consumed here ends the run outside finalizeRun.
          Effect.andThen(repository.getAgentRunById({ id: run.id })),
          Effect.flatMap((ended) =>
            Option.isSome(ended) && ended.value.completedAt !== null
              ? releaseEndedRunSessions(run.threadId)
              : Effect.void,
          ),
        ),
      { discard: true, concurrency: 1 },
    );
  });

  /**
   * A matching agent that cannot start leaves a reason in the task's history, once per
   * trigger change and agent edit, so the task does not wait silently.
   */
  const recordNotStarted = Effect.fn("TaskAgentService.recordNotStarted")(function* (
    task: Task,
    agent: TaskAgent,
    reason: string,
  ) {
    yield* Effect.logInfo("Task agent not started", {
      taskId: task.id,
      agentId: agent.id,
      reason,
    });
    yield* appendEvent(
      task,
      "task.agent-not-started",
      { agentId: agent.id, agentName: agent.name, reason },
      TaskEventId.make(
        `${task.id}:agent-not-started:${agent.id}:${task.triggerChangedAt}:${agent.updatedAt}`,
      ),
    );
  });

  /**
   * Run-status agents start for an unhandled terminal run of another agent;
   * every other agent starts on task state, subject to `runsAgain`.
   */
  const startAgent = Effect.fn("TaskAgentService.startAgent")(function* (
    queuedAgent: TaskAgent,
    queuedTask: Task,
    startCeiling: RunModes | null | undefined,
  ) {
    // Jobs carry the state from when they were queued; a later close, disable,
    // delete or notBefore must win, so decide on the stored state.
    const currentTask = yield* repository.getById({ id: queuedTask.id });
    const currentAgent = yield* repository.getAgentById({ id: queuedAgent.id });
    if (Option.isNone(currentTask) || Option.isNone(currentAgent)) return;
    const task = currentTask.value;
    const agent = currentAgent.value;
    if (!startsForTask(agent, task, Date.parse(yield* now))) return;
    if (
      Option.isSome(
        yield* repository.findActiveAgentRunForTaskAgent({
          taskId: task.id,
          agentId: agent.id,
        }),
      )
    )
      return;

    const [previousRun] = yield* repository.searchAgentRuns({
      taskId: task.id,
      agentId: agent.id,
      limit: 1,
    });
    let trigger: RunTrigger | null = null;
    if (agent.startRunStatuses.length > 0) {
      const triggerRuns = yield* repository.findRunStatusTriggers({
        taskId: task.id,
        agentId: agent.id,
        statuses: agent.startRunStatuses,
        completedAfter: agent.createdAt,
      });
      for (const triggerRun of triggerRuns) {
        const triggerAgent = Option.getOrNull(
          yield* repository.getAgentById({ id: triggerRun.agentId }),
        );
        const triggerShell =
          triggerRun.remoteEnvironmentId === null &&
          (triggerRun.status === "failed" || triggerRun.status === "blocked")
            ? yield* threads
                .getThreadShell(triggerRun.threadId)
                .pipe(Effect.orElseSucceed(() => null))
            : null;
        // A remote run's chat is not here; it started in its agent's modes, known while
        // nobody edited that agent since.
        const triggerModes =
          triggerRun.remoteEnvironmentId === null
            ? triggerShell
            : triggerAgent !== null &&
                Date.parse(triggerAgent.updatedAt) <= Date.parse(triggerRun.startedAt)
              ? agentRunModes(triggerAgent.config)
              : null;
        // A blocked run reported its own outcome, by result or release, so an agent
        // acting on it runs within that run's modes, whichever pass starts it. A
        // refused run stays unhandled and the agent may take an older one instead.
        if (
          triggerRun.status === "blocked" &&
          (triggerModes === null ||
            broaderRunMode(agentRunModes(agent.config), {
              runtimeMode: triggerModes.runtimeMode,
              interactionMode: triggerModes.interactionMode,
            }) !== null)
        ) {
          yield* recordNotStarted(
            task,
            agent,
            `${agent.name} didn't pick up this blocked task: it needs more permissions than the run that got blocked. Start it yourself from Tasks.`,
          );
          continue;
        }
        trigger = {
          run: triggerRun,
          agentName: triggerAgent?.name ?? null,
          // A failed run's provider error is its thread's last error, as V1's session error was.
          reason: triggerRun.status === "failed" ? triggerShell?.lastError?.trim() || null : null,
        };
        break;
      }
      if (trigger === null) return;
    } else if (previousRun !== undefined && !runsAgain(agent, task, previousRun)) {
      return;
    }
    if (
      startCeiling !== undefined &&
      (startCeiling === null || broaderRunMode(agentRunModes(agent.config), startCeiling) !== null)
    ) {
      yield* recordNotStarted(
        task,
        agent,
        startCeiling === null
          ? `${agent.name} didn't start: the chat that changed this task can't start agents right now. Change the task yourself in Tasks to start it.`
          : `${agent.name} didn't start: the chat that changed this task has fewer permissions than the agent needs. Change the task yourself in Tasks to start it.`,
      );
      return;
    }

    const timestamp = yield* now;
    const settings = yield* runPromptSettings(task);
    const threadId = ThreadId.make(yield* randomId("task-agent"));
    const runId = TaskAgentRunId.make(yield* randomId("task-agent-run"));
    const { runtimeMode, interactionMode } = agentRunModes(agent.config);
    const modelSelection = agent.config.modelSelection;
    const title = `${agent.name}: ${task.title}`;

    // Eligibility is re-checked inside the insert, so a close, postponement,
    // disable or delete committed since the checks above wins.
    const run = yield* repository
      .startAgentRun({
        id: runId,
        taskId: task.id,
        agentId: agent.id,
        threadId,
        modelSelection,
        status: "running",
        startedAt: timestamp,
        completedAt: null,
        triggerRunId: trigger?.run.id ?? null,
        continuesRunId: null,
        remoteEnvironmentId: agent.runOn,
        remoteThreadId: null,
        startableAt: timestamp,
      })
      .pipe(
        Effect.map(Option.getOrNull),
        Effect.catch((cause) =>
          repository
            .findActiveAgentRunForTaskAgent({ taskId: task.id, agentId: agent.id })
            .pipe(
              Effect.flatMap((active) =>
                Option.isSome(active) ? Effect.succeed(null) : Effect.fail(cause),
              ),
            ),
        ),
      );
    if (run === null) {
      // A change committed since the checks above wins silently. A task that still
      // matches was refused for the one rule not checked above: a bot works only in
      // its own projects.
      const latest = yield* repository.getById({ id: task.id });
      if (
        Option.isSome(latest) &&
        startsForTask(agent, latest.value, Date.parse(yield* now)) &&
        Option.isNone(
          yield* repository.findActiveAgentRunForTaskAgent({
            taskId: task.id,
            agentId: agent.id,
          }),
        )
      )
        yield* recordNotStarted(
          latest.value,
          agent,
          "This is a bot, and this task's project is not one of its projects. Add the project in the bot's settings, or create the task in one of its projects.",
        );
      return;
    }

    if (run.remoteEnvironmentId !== null) {
      yield* followRemoteRun(run.id);
      return;
    }

    yield* Effect.gen(function* () {
      // The agents' queue: unarchived agent tasks, plus this task when a tag
      // handed a person task over.
      const globallyOrderedTasks = (yield* repository.listTriggerCandidates()).filter(
        ({ id, audience }) => audience === "agent" || id === task.id,
      );
      const globalIndex = globallyOrderedTasks.findIndex(({ id }) => id === task.id);
      // Read after the run started: it carries the run's claim and current output.
      const startedTask = globallyOrderedTasks[globalIndex] ?? task;
      const globalPosition = {
        index: globalIndex < 0 ? globallyOrderedTasks.length : globalIndex + 1,
        total: globallyOrderedTasks.length,
      };
      const events = yield* recentTaskEvents(task);
      const botRows = yield* sql`SELECT 1 FROM bots WHERE agent_id = ${agent.id}`;
      // Task-agent threads run in the project root and stay out of thread
      // lists; the task UI links to them.
      yield* threads.dispatch({
        type: "thread.create",
        createdBy: "agent",
        creationSource: "server",
        commandId: CommandId.make(yield* randomId("task-agent-thread-create")),
        threadId,
        projectId: task.projectId,
        title,
        modelSelection,
        runtimeMode,
        interactionMode,
        branch: null,
        worktreePath: null,
        sidebarHidden: true,
      });
      yield* threads.sendToThread({
        projectId: task.projectId,
        commandId: CommandId.make(yield* randomId("task-agent-turn-start")),
        threadId,
        messageId: taskAgentRunMessageId(run.id),
        text: prompt({
          agent,
          isBot: botRows.length > 0,
          task: startedTask,
          runId: run.id,
          threadId,
          settings,
          globalPosition,
          trigger,
          events,
          previousRun: previousRun ?? null,
        }),
        attachments: [],
        modelSelection,
        mode: "auto",
        createdBy: "agent",
        creationSource: "server",
      });
      yield* appendEvent(task, "task.agent-started", {
        agentId: agent.id,
        agentRunId: run.id,
        threadId,
        role: agent.config.role,
        ...(trigger !== null ? { triggerRunId: trigger.run.id } : {}),
      });
      yield* recordFirstUse("app.first_agent_run");
    }).pipe(
      Effect.onInterrupt(() =>
        finishUnrecoverableRun({
          run,
          task,
          status: "failed",
          reason: RUN_CUT_OFF_REASON,
          reasonCode: "startup_interrupted",
          interrupt: true,
        }).pipe(Effect.ignore),
      ),
      Effect.catchCause((cause) =>
        Effect.gen(function* () {
          yield* finishUnrecoverableRun({
            run,
            task,
            status: "failed",
            reason: `Couldn't start ${agent.name}${
              readableCauseReason(cause) === undefined ? "" : `: ${readableCauseReason(cause)}`
            }. Fix it in Settings, then retry.`,
            reasonCode: "startup_failed",
            interrupt: true,
          }).pipe(Effect.ignore);
          yield* Effect.logError("Failed to start task agent", {
            taskId: task.id,
            agentId: agent.id,
            cause,
          });
        }),
      ),
    );
  });

  const startMatchingAgents = Effect.fn("TaskAgentService.startMatchingAgents")(function* (
    agents: ReadonlyArray<TaskAgent>,
    task: Task,
    startCeiling?: RunModes | null,
  ) {
    const nowMs = Date.parse(yield* now);
    yield* Effect.forEach(
      agents.filter((agent) => startsForTask(agent, task, nowMs)),
      (agent) => startAgent(agent, task, startCeiling),
      { discard: true, concurrency: 1 },
    );
  });

  const reconcileTask = Effect.fn("TaskAgentService.reconcileTask")(function* ({
    task: queuedTask,
    reason,
    releasedRunId,
    startCeiling,
  }: TaskChangedInput) {
    // Archive and unarchive record their own history events in the repository;
    // a deleted task's events went with it.
    if (
      reason !== "run-finished" &&
      reason !== "archived" &&
      reason !== "unarchived" &&
      reason !== "deleted"
    ) {
      yield* appendEvent(queuedTask, `task.${reason}`, {
        status: queuedTask.status,
        tags: queuedTask.tags,
      });
    }
    const current =
      reason === "deleted"
        ? null
        : Option.getOrNull(yield* repository.getById({ id: queuedTask.id }));
    const task = current ?? queuedTask;
    const active = yield* repository.listActiveAgentRunsForTask({ id: task.id });
    yield* Effect.forEach(
      active,
      (run) =>
        Effect.gen(function* () {
          const agent = Option.getOrNull(yield* repository.getAgentById({ id: run.agentId }));
          const stopReason = current === null ? "task-deleted" : endingStopReason(agent, current);
          if (stopReason !== null) yield* stopActiveRun(run, stopReason);
          else if (run.id === releasedRunId) yield* releaseRun(run, queuedTask);
        }),
      { discard: true, concurrency: 1 },
    );
    if (current === null) return;
    const agents = yield* repository.listAllAgents();
    yield* startMatchingAgents(agents, task, startCeiling);
    if (reason === "created" || reason === "updated") {
      const waiting = noMatchingAgentReason(agents, task, Date.parse(yield* now));
      if (waiting !== null && active.length === 0) {
        yield* appendEvent(
          task,
          "task.no-matching-agent",
          { reason: waiting },
          TaskEventId.make(`${task.id}:no-matching-agent:${task.triggerChangedAt}`),
        );
      }
    }
  });

  const reconcileAgent = Effect.fn("TaskAgentService.reconcileAgent")(function* ({
    agent,
    reason,
  }: TaskAgentChangedInput) {
    const runs = (yield* repository.listAllActiveAgentRuns()).filter(
      (run) => run.agentId === agent.id,
    );
    yield* Effect.forEach(
      runs,
      (run) =>
        Effect.gen(function* () {
          const task = Option.getOrNull(yield* repository.getById({ id: run.taskId }));
          const stopReason = reason === "deleted" ? "agent-deleted" : endingStopReason(agent, task);
          if (stopReason !== null) yield* stopActiveRun(run, stopReason);
        }),
      { discard: true, concurrency: 1 },
    );
    if (reason === "deleted" || !agentWorks(agent)) return;
    yield* Effect.forEach(
      yield* repository.listTriggerCandidates(),
      (task) => startMatchingAgents([agent], task),
      { discard: true, concurrency: 1 },
    );
  });

  const recover = Effect.gen(function* () {
    yield* reconcileActiveRuns;
    yield* Effect.forEach(yield* repository.listRemoteStops(), followRemoteStop, {
      discard: true,
    });
    const agents = (yield* repository.listAllAgents()).filter(agentWorks);
    yield* Effect.forEach(
      yield* repository.listTriggerCandidates(),
      (task) => startMatchingAgents(agents, task),
      { discard: true, concurrency: 1 },
    );
  });

  /**
   * Message delivery for `messageRun`: `send` delivers the text as a turn;
   * `adopted` means a person's message already started the thread's next v2
   * run, at `startedAt`, so an active run is left alone and a continuation
   * starts from that v2 run instead of sending a turn of its own.
   */
  type RunMessage =
    | { readonly type: "send"; readonly text: string }
    | { readonly type: "adopted"; readonly startedAt: string };

  /** Why nothing can be written in a remote run's chat right now; null when it can. */
  const remoteChatRefusal = Effect.fn("TaskAgentService.remoteChatRefusal")(function* (
    run: TaskAgentRun,
    agent: TaskAgent,
  ) {
    const target = remoteTarget(run);
    if (target === null)
      return run.completedAt === null
        ? `Couldn't send this to ${agent.name}: the linked computer hasn't confirmed yet that the run started there. Try again once it has.`
        : `Couldn't send this to ${agent.name}: this run never started on the linked computer, so it has no chat to continue. Start it again from the task.`;
    const computer = yield* computerName(target.environmentId);
    return yield* remoteRuns.chat(target).pipe(
      Effect.as(null),
      Effect.catch(({ final, answered, message }) =>
        Effect.succeed(
          final || answered
            ? `Couldn't send this to ${agent.name} on ${computer}: ${message}`
            : `Couldn't send this to ${agent.name}: ${computer} can't be reached right now, so nothing was sent. Try again when it answers.`,
        ),
      ),
    );
  });

  /** Writes in the chat of an active remote run; answers with the reason when it could not. */
  const messageRemoteRun = Effect.fn("TaskAgentService.messageRemoteRun")(function* (
    run: TaskAgentRun,
    target: RemoteRunTarget,
    agent: TaskAgent,
    text: string,
  ) {
    const computer = yield* computerName(target.environmentId);
    const requestId = yield* randomId("message");
    return yield* remoteRuns.send(target, text, requestId).pipe(
      Effect.retry({ times: 1, while: ({ final, answered }) => !final && !answered }),
      Effect.timeoutOrElse({
        duration: REMOTE_MESSAGE_LIMIT,
        orElse: () =>
          Effect.fail(
            new RemoteComputerError({ message: "No answer.", final: false, answered: false }),
          ),
      }),
      Effect.as(null),
      Effect.catch(({ final, answered, message }) =>
        Effect.succeed(
          final || answered
            ? `Couldn't send this to ${agent.name} on ${computer}: ${message}`
            : `${computer} stopped answering while this was sent to ${agent.name}, so it may or may not have arrived. Read the run's chat before you send it again.`,
        ),
      ),
      Effect.ensuring(
        Effect.sync(() => remoteMessages.set(run.id, (remoteMessages.get(run.id) ?? 0) + 1)),
      ),
    );
  });

  const continueRun = Effect.fn("TaskAgentService.continueRun")(function* (
    id: TaskAgentRunId,
    message: RunMessage,
  ) {
    const refuse = (error: string, activeRunId?: TaskAgentRunId): MessageRunResult => ({
      ok: false,
      error,
      ...(activeRunId !== undefined ? { activeRunId } : {}),
    });
    const found = yield* repository.getAgentRunById({ id });
    if (Option.isNone(found)) return refuse(`Agent run '${id}' was not found.`);
    // Set while a continuation exists whose first turn has not been sent yet.
    const pending: {
      current: { readonly continuation: TaskAgentRun; readonly task: Task } | null;
    } = { current: null };
    // Asked before the lock: a stop waits for it, and a computer that hangs answers late.
    const remoteRefusal =
      found.value.remoteEnvironmentId === null
        ? null
        : yield* repository
            .getAgentById({ id: found.value.agentId })
            .pipe(
              Effect.flatMap((agent) =>
                Option.isNone(agent)
                  ? Effect.succeed(null)
                  : remoteChatRefusal(found.value, agent.value),
              ),
            );
    // Decided and sent under the thread's lock, against the run's current state,
    // so a finalizer cannot act on this thread in between.
    const outcome = yield* withThreadLock(
      found.value.threadId,
      Effect.gen(function* () {
        const runOption = yield* repository.getAgentRunById({ id });
        if (Option.isNone(runOption)) return refuse(`Agent run '${id}' was not found.`);
        const run = runOption.value;
        const remote = run.remoteEnvironmentId !== null;
        const thread = remote
          ? null
          : (Option.getOrNull(yield* readThreadRuns(run.threadId))?.thread ?? null);
        if (thread === null && !remote)
          return refuse(`Thread '${run.threadId}' of agent run '${id}' was not found.`);
        const taskOption = yield* repository.getById({ id: run.taskId });
        if (Option.isNone(taskOption)) return refuse(`Task '${run.taskId}' was not found.`);
        const task = taskOption.value;
        if (task.archivedAt !== null)
          return refuse(`Task '${task.id}' is archived. Unarchive it before messaging its runs.`);
        const agentOption = yield* repository.getAgentById({ id: run.agentId });
        if (Option.isNone(agentOption)) return refuse(`Agent '${run.agentId}' was not found.`);
        const agent = agentOption.value;
        if (agent.archivedAt !== null)
          return refuse(
            `Agent '${agent.name}' (${agent.id}) is archived. Unarchive it before messaging its runs.`,
          );
        if (!agent.enabled)
          return refuse(
            `Agent '${agent.name}' (${agent.id}) is disabled. Enable it before messaging its runs.`,
          );

        // The same delivery a person's message gets: v2 steers a running turn
        // and otherwise starts a new run on the thread.
        const sendTurn = Effect.fn("TaskAgentService.sendTurn")(function* (
          messageId: MessageId,
          messageText: string,
        ) {
          yield* threads.sendToThread({
            projectId: thread?.projectId ?? task.projectId,
            commandId: CommandId.make(yield* randomId("task-agent-message-turn")),
            threadId: run.threadId,
            messageId,
            text: messageText,
            attachments: [],
            mode: "auto",
            createdBy: "agent",
            creationSource: "server",
          });
        });

        if (run.completedAt === null) {
          if (run.status.startsWith("finalizing:"))
            return refuse(
              `Couldn't send this to ${agent.name}: the run is still wrapping up. Try again in a moment; it then continues as a new run (run ${id}).`,
            );
          const target = remoteTarget(run);
          if (remoteRefusal !== null) return refuse(remoteRefusal);
          if (target !== null && message.type === "send") {
            const refusal = yield* messageRemoteRun(run, target, agent, message.text);
            if (refusal !== null) return refuse(refusal);
          } else if (message.type === "send")
            yield* sendTurn(MessageId.make(yield* randomId("task-agent-message")), message.text);
          return { ok: true, run, continued: false } satisfies MessageRunResult;
        }

        const activeRefusal = (active: TaskAgentRun) =>
          refuse(
            `Couldn't send this to ${agent.name}: it is already working on this task in another run. Message that run instead (run ${active.id}, thread ${active.threadId}).`,
            active.id,
          );
        const findActive = repository.findActiveAgentRunForTaskAgent({
          taskId: task.id,
          agentId: agent.id,
        });
        const active = yield* findActive;
        if (Option.isSome(active)) return activeRefusal(active.value);
        if (remoteRefusal !== null) return refuse(remoteRefusal);
        const timestamp = message.type === "adopted" ? message.startedAt : yield* now;
        const reopensFailed =
          task.audience === "agent" &&
          isFailedTaskStatus(task.status) &&
          marksCrashedRunsFailed(yield* repository.workflowVersion());
        // Unarchived task and enabled agent are re-checked inside the insert, so a
        // close, disable or delete committed since the checks above wins.
        const created = yield* repository
          .startAgentRun({
            id: TaskAgentRunId.make(yield* randomId("task-agent-run")),
            taskId: task.id,
            agentId: agent.id,
            threadId: run.threadId,
            modelSelection: thread?.modelSelection ?? run.modelSelection,
            status: "running",
            startedAt: timestamp,
            completedAt: null,
            triggerRunId: null,
            continuesRunId: run.id,
            remoteEnvironmentId: run.remoteEnvironmentId,
            // Known, but set only once the message arrived there: until then the chat's last
            // turn is the ended run's, and its result must not count again.
            remoteThreadId: null,
            ...(remote && message.type === "send" ? { remoteMessage: message.text } : {}),
            // Explicit messages ignore notBefore.
            startableAt: null,
            ...(reopensFailed
              ? { reopenTaskStatus: { from: FAILED_TASK_STATUS, to: RESUMED_TASK_STATUS } }
              : {}),
          })
          .pipe(
            Effect.map((continuation) => ({
              continuation: Option.getOrNull(continuation),
              active: null,
            })),
            // The one-active-run index lost a race against another start.
            Effect.catch((cause) =>
              findActive.pipe(
                Effect.flatMap((raced) =>
                  Option.isSome(raced)
                    ? Effect.succeed({ continuation: null, active: raced.value })
                    : Effect.fail(cause),
                ),
              ),
            ),
          );
        if (created.active !== null) return activeRefusal(created.active);
        const continuation = created.continuation;
        if (continuation === null)
          return refuse(
            `Couldn't send this to ${agent.name}: the task was archived, or the agent was turned off or deleted, while the message was being sent.`,
          );

        if (remote) {
          yield* followRemoteRun(continuation.id);
          return { ok: true, run: continuation, continued: true } satisfies MessageRunResult;
        }

        if (message.type === "send") {
          pending.current = { continuation, task };
          const startedTask = Option.getOrElse(
            yield* repository
              .getById({ id: task.id })
              .pipe(Effect.orElseSucceed(() => Option.none<Task>())),
            () => task,
          );
          const sent = yield* Effect.exit(
            sendTurn(
              taskAgentRunMessageId(continuation.id),
              `Task-agent run continued:
This thread continues ended run ${run.id} (status "${run.status}") as a new run.
- agentRunId: ${continuation.id}
${claimLine(startedTask, continuation.id)}
Finish as before: release the task in your final task_update, or end with a fenced task_agent_result JSON block.

${message.text}`,
            ),
          );
          if (sent._tag === "Failure") {
            return {
              sendFailure: `Couldn't send this to ${agent.name}${
                readableCauseReason(sent.cause) === undefined
                  ? ""
                  : `: ${readableCauseReason(sent.cause)}`
              }. Try again in a moment.`,
            } as const;
          }
          pending.current = null;
        }
        yield* appendEvent(task, "task.agent-started", {
          agentId: agent.id,
          agentRunId: continuation.id,
          threadId: run.threadId,
          role: agent.config.role,
          continuesRunId: run.id,
        });
        return { ok: true, run: continuation, continued: true } satisfies MessageRunResult;
      }),
    ).pipe(
      // Finishing takes the same lock, so it runs only after the lock is released.
      Effect.onInterrupt(() =>
        pending.current === null
          ? Effect.void
          : finishUnrecoverableRun({
              run: pending.current.continuation,
              task: pending.current.task,
              status: "failed",
              reason: RUN_CUT_OFF_REASON,
              reasonCode: "continuation_interrupted",
              interrupt: false,
            }).pipe(Effect.ignore),
      ),
    );
    if ("sendFailure" in outcome) {
      if (pending.current !== null) {
        yield* finishUnrecoverableRun({
          run: pending.current.continuation,
          task: pending.current.task,
          status: "failed",
          reason: outcome.sendFailure,
          reasonCode: "continuation_failed",
          interrupt: false,
        }).pipe(Effect.ignore);
      }
      return refuse(outcome.sendFailure);
    }
    return outcome;
  });

  const messageRun: TaskAgentServiceShape["messageRun"] = ({ id, text }) =>
    continueRun(id, { type: "send", text });

  /**
   * A person's message that starts a v2 run in a task-agent run's thread
   * continues the thread's latest run as agent_run_message would. Where that
   * refuses (archived task, disabled agent, another active run), or the run is
   * still active, the message stays a plain chat turn.
   */
  const continueFromPersonMessage = Effect.fn("TaskAgentService.continueFromPersonMessage")(
    function* (v2Run: OrchestrationV2Run) {
      const latest = yield* repository.findLatestAgentRunByThreadId({ threadId: v2Run.threadId });
      if (Option.isNone(latest) || latest.value.completedAt === null) return;
      const { messages } = yield* threads.getThreadRecords(v2Run.threadId, ["messages"], {
        messageIds: [v2Run.userMessageId],
      });
      const message = messages[0];
      // Usage-limit auto-resume is the server's (`limit-resume:` ids) but continues the person's run.
      if (message?.createdBy !== "user" && !message?.id.startsWith("limit-resume:")) return;
      const result = yield* continueRun(latest.value.id, {
        type: "adopted",
        startedAt: iso(v2Run.requestedAt),
      });
      if (!result.ok)
        yield* Effect.logInfo("A person's message did not continue a task-agent run", {
          agentRunId: latest.value.id,
          reason: result.error,
        });
    },
  );

  /**
   * After a server restart only a thread's active task-agent run may continue,
   * and only its own v2 work, so the turn stays accounted, assigned and
   * stoppable. An ended run (whose provider may still hold native background
   * work) or one its agent or task now ends gets no turn outside a run.
   */
  const admitsRestartContinuation = Effect.fn("TaskAgentService.admitsRestartContinuation")(
    function* (input: Parameters<RestartContinuationGate>[0]) {
      const active = yield* repository.findActiveAgentRunByThreadId({ threadId: input.threadId });
      if (Option.isNone(active) || active.value.status.startsWith("finalizing:")) return false;
      const run = active.value;
      const agent = Option.getOrNull(yield* repository.getAgentById({ id: run.agentId }));
      const task = Option.getOrNull(yield* repository.getById({ id: run.taskId }));
      if (endingStopReason(agent, task) !== null) return false;
      const records = yield* readThreadRuns(input.threadId);
      const source = Option.isSome(records)
        ? records.value.runs.find((candidate) => candidate.id === input.sourceRunId)
        : undefined;
      return (
        source !== undefined &&
        DateTime.toEpochMillis(source.requestedAt) >= Date.parse(run.startedAt)
      );
    },
    (effect, input) =>
      effect.pipe(
        Effect.catch((cause) =>
          Effect.logWarning("Task-agent restart continuation refused: run state unreadable", {
            threadId: input.threadId,
            cause,
          }).pipe(Effect.as(false)),
        ),
      ),
  );

  // Decided and sent under the thread's lock, so a finalizer cannot end the
  // run between the decision and the turn. Threads no run used are not ours.
  yield* registerRestartContinuationGate((input, send) =>
    Effect.gen(function* () {
      const owned = yield* repository
        .findLatestAgentRunByThreadId({ threadId: input.threadId })
        .pipe(
          Effect.map(Option.isSome),
          // Unreadable: the admission below refuses what it cannot confirm.
          Effect.orElseSucceed(() => true),
        );
      if (!owned) return yield* Effect.as(send, true);
      return yield* withThreadLock(
        input.threadId,
        Effect.gen(function* () {
          if (!(yield* admitsRestartContinuation(input))) return false;
          yield* send;
          return true;
        }),
      );
    }),
  );

  const stopRun: TaskAgentServiceShape["stopRun"] = Effect.fn("TaskAgentService.stopRun")(
    function* ({ id }) {
      const run = yield* repository.getAgentRunById({ id });
      if (Option.isNone(run)) return run;
      if (run.value.completedAt === null) {
        yield* stopActiveRun(run.value, "stop-requested");
        const tried = remoteStops.get(id);
        if (tried !== undefined)
          yield* Deferred.await(tried).pipe(Effect.timeoutOption(REMOTE_STOP_WAIT));
      }
      return yield* repository.getAgentRunById({ id });
    },
  );

  // A v2 run reaching a terminal status settles the task-agent run on its
  // thread right away; the periodic pass below covers missed events and
  // grace periods. A v2 run a person's message starts may continue an ended
  // run first; events are handled in order, so it is recorded before it ends.
  yield* threads.streamDomainEvents.pipe(
    Stream.filter(
      (event) =>
        event.type === "run.created" ||
        (event.type === "run.updated" &&
          !isActiveRun(event.payload) &&
          event.payload.status !== "queued"),
    ),
    Stream.runForEach((event) =>
      Effect.gen(function* () {
        if (event.type === "run.created") {
          yield* continueFromPersonMessage(event.payload);
          return;
        }
        if (event.type !== "run.updated") return;
        const active = yield* repository.findActiveAgentRunByThreadId({
          threadId: event.threadId,
        });
        if (Option.isSome(active)) yield* reconcileRun(active.value, yield* now);
        // Only v2 work of the thread's latest task-agent run, once that run
        // has ended; later plain conversation in the thread keeps its session.
        const latest = yield* repository.findLatestAgentRunByThreadId({
          threadId: event.threadId,
        });
        const requestedAt = DateTime.toEpochMillis(event.payload.requestedAt);
        if (
          Option.isSome(latest) &&
          latest.value.completedAt !== null &&
          Date.parse(latest.value.startedAt) <= requestedAt &&
          requestedAt <= Date.parse(latest.value.completedAt)
        ) {
          yield* releaseEndedRunSessions(event.threadId);
        }
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Failed to handle a v2 run event for task-agent runs", { cause }),
        ),
      ),
    ),
    (stream) => retryOperational(stream, { operation: "task-agent-run-events" }),
    forkParked,
  );

  // Background work waits for server activation, so a standby server never
  // starts or settles runs.
  yield* forkParked(
    Effect.forever(
      Effect.sleep(ACTIVE_RUN_RECONCILIATION_INTERVAL).pipe(Effect.andThen(reconcileActiveRuns)),
    ),
  );

  // Wakes tasks whose notBefore passed since the previous sweep. Tasks already
  // due at startup are covered by `recover`.
  let notBeforeSweptUntil = yield* now;
  yield* forkParked(
    Effect.forever(
      Effect.sleep(NOT_BEFORE_SWEEP_INTERVAL).pipe(
        Effect.andThen(
          Effect.gen(function* () {
            const until = yield* now;
            const due = yield* repository.listTasksReachingNotBefore({
              after: notBeforeSweptUntil,
              until,
            });
            yield* Effect.forEach(
              due,
              (task) => scheduleTaskChanged({ task, reason: "not-before-reached" }),
              { discard: true },
            );
            notBeforeSweptUntil = until;
          }).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("Failed to wake tasks reaching notBefore", { cause }),
            ),
          ),
        ),
      ),
    ),
  );

  const process = (job: ReconciliationJob) => {
    const effect = job.type === "task" ? reconcileTask(job.input) : reconcileAgent(job.input);
    return retryOperational(effect, {
      operation: "task-reconciliation-job",
      jobType: job.type,
    });
  };
  yield* forkParked(Effect.forever(Queue.take(jobs).pipe(Effect.flatMap(process))));

  return {
    scheduleTaskChanged,
    scheduleAgentChanged: (input) =>
      Queue.offer(jobs, { type: "agent", input }).pipe(Effect.asVoid),
    stopRun,
    messageRun,
    recover,
  } satisfies TaskAgentServiceShape;
});

export const TaskAgentServiceLive = Layer.effect(TaskAgentService, make);
