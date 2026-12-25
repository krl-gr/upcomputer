import type {
  Task,
  TaskAgent,
  TaskAgentRun,
  TaskAgentRunId,
  TaskEvent,
  TaskPromptSettings,
} from "@t3tools/tasks-contracts/v1";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";

import { BLOCKED_TASK_STATUS, RESUMED_TASK_STATUS } from "./runStatuses.ts";
import { previousRunSection, recentEventsSection } from "./TaskAgentRunContext.ts";

function taskMetadata(metadata: unknown): string {
  try {
    return metadata == null ? "(none)" : JSON.stringify(metadata, null, 2);
  } catch {
    return String(metadata);
  }
}

export interface RunTrigger {
  readonly run: TaskAgentRun;
  readonly agentName: string | null;
  readonly reason: string | null;
}

function triggerSection(trigger: RunTrigger | null, here = true): string {
  if (trigger === null) return "";
  const { run } = trigger;
  return `
Triggering run:
This run started because another agent's latest run on this task ended with status "${run.status}".
- runId: ${run.id}
- agentId: ${run.agentId}${trigger.agentName ? ` (${trigger.agentName})` : ""}
- threadId: ${run.threadId}
- completedAt: ${run.completedAt ?? "(unknown)"}
- reason: ${trigger.reason ?? "(not recorded; see the task output and events)"}
${here ? "Inspect it with agent_run_transcript when that tool is available. " : ""}Leave "status" out of your task_agent_result unless you mean to change the task status.
`;
}

/**
 * How a run learns whether it holds its task. The server claims the task when
 * the run starts unless another active run holds it (see startAgentRun).
 */
export function claimLine(task: Task, runId: TaskAgentRunId): string {
  return task.assigneeAgentRunId === runId
    ? `- This run holds the task: the server set assigneeAgentRunId to "${runId}" when the run started. Do not claim it again.`
    : `- Claim the task by setting assigneeAgentRunId to "${runId}".`;
}

/** The task's output when the run started, so the agent need not fetch it. */
function outputSection(task: Task): string {
  const output = task.output?.trim();
  return output ? `\nCurrent output:\n${output}\n` : "";
}

/**
 * `task` and `events` are read after the run started, so they show the run's
 * claim, current output and recent events. Nothing here depends on the time
 * the message is built.
 */
export function prompt(input: {
  readonly agent: TaskAgent;
  /** Every turn of a bot carries its instructions in the bot block, before this message. */
  readonly isBot: boolean;
  readonly task: Task;
  readonly runId: TaskAgentRunId;
  readonly threadId: ThreadId;
  readonly settings: TaskPromptSettings;
  readonly globalPosition: { readonly index: number; readonly total: number };
  readonly trigger: RunTrigger | null;
  readonly events: ReadonlyArray<TaskEvent>;
  readonly previousRun: TaskAgentRun | null;
}): string {
  const { agent, task, runId, threadId, settings, globalPosition, trigger } = input;
  return `${input.isBot ? "" : agent.config.instructions.trim()}

Task execution guidance:
${settings.taskExecution.trim() || "(none)"}

Assigned task:
- id: ${task.id}
- rank: ${task.rank} (global position ${globalPosition.index} of ${globalPosition.total} in this environment; informational only)
- projectId: ${task.projectId}
- title: ${task.title}
- status: ${task.status}
- tags: ${task.tags.length > 0 ? task.tags.join(", ") : "(none)"}

Description:
${task.description || "(empty)"}
${outputSection(task)}
Metadata:
${taskMetadata(task.metadata)}
${recentEventsSection(input.events)}${previousRunSection(input.previousRun, Boolean(task.output?.trim()))}
Agent run identity:
- agentId: ${agent.id}
- agentRunId: ${runId}
- threadId: ${threadId}
${triggerSection(trigger)}
Task system protocol:
- Work only on the assigned task. The task above, its output and its recent events are current as of this run's start, so do not call task_get at the start. Call it only right before changing the task, when another run may have changed it since.
${claimLine(task, runId)}
- Update task status and append concise findings as work proceeds.
- Keep task output synchronized with the latest concise result when explicitly continuing work in this thread.
- Downstream task ancestry is recorded automatically from this thread by the server.
- Set the task's final status yourself with task_update, as your last call and with assigneeAgentRunId null in the same update. Releasing the task ends this run at once, so do everything else first; nothing is needed after it.
- To use the result of an agent you started with delegate_task, end your turn without releasing the task and without a result block: this run stays active, and you continue in it when that agent finishes.
- If you cannot continue, make that final update with status "${BLOCKED_TASK_STATUS}" and the blocker and what you need in the output. The run then ends as blocked, which reports it to the chat that created the task and to agents that handle blocked runs.
- If you end without releasing the task, finish with a fenced task_agent_result JSON block. Its "status" never overrides a status you set during this run; add it, with an existing status name, only if you did not set one.

~~~task_agent_result
{"summary":"Outcome summary.","blocked":false,"events":[]}
~~~`.trim();
}

/**
 * The first message of a run on a linked computer. Its task tools act on that computer's own
 * board, so the run reports everything in its result block and the server here applies it.
 * The worker's instructions follow the shared guidance: when they came first, models took the
 * final status from the guidance and the task skipped its review.
 */
export function remotePrompt(input: {
  readonly agent: TaskAgent;
  readonly task: Task;
  readonly settings: TaskPromptSettings;
  /** What the linked computer is called here. */
  readonly computer: string;
  readonly machineNote: string;
  readonly trigger: RunTrigger | null;
  readonly events: ReadonlyArray<TaskEvent>;
  readonly previousRun: TaskAgentRun | null;
}): string {
  const { agent, task, settings, computer, trigger } = input;
  const machineNote = input.machineNote.trim();
  return `Task execution guidance:
${settings.taskExecution.trim() || "(none)"}

Your instructions. Where they differ from the guidance above, follow them:
${agent.config.instructions.trim()}

This computer:
You work on ${computer}. The task belongs to another computer, and the instructions and guidance above were written there, so paths and tool locations in them may be different here.
${machineNote ? `Note about ${computer}. Where it differs from the instructions and guidance above, follow the note:\n${machineNote}\n` : ""}
Assigned task:
- id: ${task.id}
- title: ${task.title}
- status: ${task.status}
- tags: ${task.tags.length > 0 ? task.tags.join(", ") : "(none)"}

Description:
${task.description || "(empty)"}
${outputSection(task)}
Metadata:
${taskMetadata(task.metadata)}
${recentEventsSection(input.events)}${previousRunSection(input.previousRun, Boolean(task.output?.trim()))}${triggerSection(trigger, false)}
Task system protocol. It replaces what the instructions and guidance above say about task tools:
- Work only on the assigned task. It is on the other computer's board, which you cannot reach. The task, agent, bot and automation tools you may have here act on this computer's own board, so never call them, not even to read this task.
- The task above, its output and its recent events are current as of this run's start. ${trigger === null ? `This run holds the task, and the other computer sets it to "${RESUMED_TASK_STATUS}" as the run starts.` : "This run holds the task."}
- Report once, at the end: finish your last message with one fenced task_agent_result JSON block. The other computer applies it to the task. What the instructions and guidance above tell you to write with task tools goes into it:
  - "status": the task's final status. If "Your instructions" name a status for this outcome, copy that name exactly: any status they name is valid, also where the task execution guidance names another. Only if they name none, take it from the guidance.${trigger === null ? " Always set it." : ""}
  - "output": the complete task output in Markdown. It replaces the current output, so repeat what must stay. Questions and decisions for the user go here. It is a JSON string: write line breaks as \\n and double quotes as \\".
  - "summary": one or two sentences for the task's history.
  - "blocked": true only when you cannot continue. Then use status "${BLOCKED_TASK_STATUS}" and put the blocker and what you need in the output.
  - "events": history entries worth keeping, each with "kind" and "message", or [].
- Skip steps about other tasks, such as starting the next queued one, and name each skipped step in the output.
- Your files and commits stay on ${computer}. For every repository you committed to, add this line to the output so the work can be fetched: Code on ${computer}: <absolute repository path>, branch <branch>, commit <full hash>
- To use the result of an agent you started with delegate_task, end your turn without a result block. You continue here when that agent finishes.

~~~task_agent_result
{"status":"<the status Your instructions name, else the one from the guidance>","output":"<task output>","summary":"<outcome>","blocked":false,"events":[]}
~~~`.trim();
}

/** The message that continues an ended run in its chat on a linked computer. */
export function remoteContinuation(input: {
  readonly task: Task;
  readonly previousRun: TaskAgentRun;
  readonly message: string;
}): string {
  const { task, previousRun, message } = input;
  return `This chat continues its ended run (status "${previousRun.status}") as a new run on the same task.
The task now has the status "${task.status}".
${outputSection(task)}
Finish as before, with one fenced task_agent_result JSON block at the end of your last message. Its "output" replaces the current output, so repeat what must stay. The task tools here still act on this computer's own board, so never call them.

${message}`;
}
