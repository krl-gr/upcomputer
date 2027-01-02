import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  sameTaskStatus,
  type Task,
  type TaskAgent,
  type TaskAgentRun,
} from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { agentMayTakeTask } from "../agents/TaskAgentService.ts";
import type { TaskRepositoryShape } from "../persistence/TaskRepository.ts";

const IN_PROGRESS = "In Progress";
/** Enough for any real setup; more are counted in agentsOmitted. */
const MAX_AGENTS = 30;
/** Per status; a longer queue reads as this many. */
const MAX_TASKS_PER_STATUS = 500;

/**
 * An enabled agent that can start on the project's tasks, as task_context
 * lists it. queue counts the unarchived tasks that carry all of its startTags
 * and that it may take (`agentMayTakeTask`), per start status and In Progress; inProgress names the In Progress ones,
 * each with the link an agent mentions it by. An
 * agent with startRunStatuses starts on failed runs, not on a queue. active
 * names the tasks its active runs hold in any status, so a run that started
 * on a To Do task of a tag-only agent shows it busy before In Progress.
 */
export interface AgentQueue {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly model: string;
  readonly startStatuses: ReadonlyArray<string>;
  readonly startTags: ReadonlyArray<string>;
  readonly startRunStatuses?: ReadonlyArray<string>;
  readonly queue?: Readonly<Record<string, number>>;
  readonly inProgress?: ReadonlyArray<QueuedTask>;
  readonly active?: ReadonlyArray<QueuedTask>;
}

interface QueuedTask {
  readonly id: string;
  readonly link: string;
}

type LinkTask = (task: Pick<Task, "id" | "title">) => QueuedTask;

/** The statuses whose tasks agentQueues needs, one spelling each: search ignores case. */
export function queueStatuses(agents: ReadonlyArray<TaskAgent>): ReadonlyArray<string> {
  return [...agents.flatMap((agent) => agent.startStatuses), IN_PROGRESS].filter(
    (status, index, all) => all.findIndex((other) => sameTaskStatus(other, status)) === index,
  );
}

export function agentQueues(
  agents: ReadonlyArray<TaskAgent>,
  tasks: ReadonlyArray<Task>,
  active: ReadonlyArray<{ readonly agentId: TaskAgentRun["agentId"]; readonly task: Task }>,
  link: LinkTask,
): ReadonlyArray<AgentQueue> {
  const named = (queued: ReadonlyArray<Task>) =>
    [...new Map(queued.map((task) => [task.id, task])).values()].map((task) => {
      const { id, link: taskLink } = link(task);
      return { id, link: taskLink };
    });
  return agents.map((agent) => {
    const held = named(active.filter((run) => run.agentId === agent.id).map((run) => run.task));
    const base = {
      id: agent.id,
      name: agent.name,
      role: agent.config.role,
      model: `${agent.config.modelSelection.instanceId}/${agent.config.modelSelection.model}`,
      startStatuses: agent.startStatuses,
      startTags: agent.startTags,
    };
    const activeField = held.length > 0 ? { active: held } : {};
    if (agent.startRunStatuses.length > 0) {
      return { ...base, startRunStatuses: agent.startRunStatuses, ...activeField };
    }
    // A person's own task is in no agent's queue unless its tags hand it over.
    const mine = tasks.filter(
      (task) =>
        agentMayTakeTask(agent, task) && agent.startTags.every((tag) => task.tags.includes(tag)),
    );
    const queue = Object.fromEntries(
      [
        ...agent.startStatuses.filter((status) => !sameTaskStatus(status, IN_PROGRESS)),
        IN_PROGRESS,
      ].map((status) => [
        status,
        mine.filter((task) => sameTaskStatus(task.status, status)).length,
      ]),
    );
    const inProgress = named(mine.filter((task) => sameTaskStatus(task.status, IN_PROGRESS)));
    return { ...base, queue, ...(inProgress.length > 0 ? { inProgress } : {}), ...activeField };
  });
}

/**
 * The project's enabled agents (its own and global ones) with their queues, so
 * a chat can route and queue a task without task_search or agent_get.
 */
export const projectAgentQueues = Effect.fn("AgentQueues.projectAgentQueues")(function* (
  repository: TaskRepositoryShape,
  projectId: ProjectId,
  link: LinkTask,
) {
  const enabled = yield* repository.searchAgents({ projectId, enabled: true, limit: 500 });
  const agents = enabled.slice(0, MAX_AGENTS);
  const queued = agents.filter((agent) => agent.startRunStatuses.length === 0);
  const tasks = yield* Effect.forEach(queued.length === 0 ? [] : queueStatuses(queued), (status) =>
    repository.search({ projectId, status, limit: MAX_TASKS_PER_STATUS }),
  );
  const agentIds = new Set(agents.map((agent) => agent.id));
  const runs = (yield* repository.listAllActiveAgentRuns()).filter((run) =>
    agentIds.has(run.agentId),
  );
  // Global agents also run in other projects; only this project's tasks show.
  const held = yield* Effect.forEach(new Set(runs.map((run) => run.taskId)), (id) =>
    repository.getById({ id }),
  );
  const projectTasks = new Map(
    held.flatMap((task) =>
      Option.isSome(task) && task.value.projectId === projectId
        ? [[task.value.id, task.value] as const]
        : [],
    ),
  );
  return {
    agents: agentQueues(
      agents,
      tasks.flat(),
      runs.flatMap(({ agentId, taskId }) => {
        const task = projectTasks.get(taskId);
        return task === undefined ? [] : [{ agentId, task }];
      }),
      link,
    ),
    ...(enabled.length > agents.length ? { agentsOmitted: enabled.length - agents.length } : {}),
  };
});
