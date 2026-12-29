import * as Schema from "effect/Schema";

/**
 * Whether an environment serves the Tasks RPC groups. V1 read this from the
 * product manifest; on v2 the client asks the server once (see
 * `environmentApi.ts`), and the server's scopes still decide every call.
 */
export type TasksWebAvailability =
  | "loading"
  /** The server predates Tasks: only an update helps. */
  | "unavailable"
  /** The server keeps failing the check, or this device may not use Tasks there. */
  | "failed"
  | "enabled";

export interface TasksWebAccess {
  readonly availability: TasksWebAvailability;
  readonly reason: string;
  readonly canReadTasks: boolean;
  readonly canMutateTasks: boolean;
  readonly canReadAgents: boolean;
  readonly canMutateAgents: boolean;
  readonly canReadAutomations: boolean;
  readonly canMutateAutomations: boolean;
}

export interface ResolveTasksWebAccessInput {
  readonly availability: TasksWebAvailability;
  readonly reason?: string;
}

const DEFAULT_REASONS: Record<TasksWebAvailability, string> = {
  loading: "Checking whether the server has Tasks.",
  unavailable: "The connected server does not serve Tasks.",
  failed: "The server failed the check for Tasks.",
  enabled: "Tasks are available.",
};

export function resolveTasksWebAccess(input: ResolveTasksWebAccessInput): TasksWebAccess {
  const enabled = input.availability === "enabled";
  return {
    availability: input.availability,
    reason: input.reason ?? DEFAULT_REASONS[input.availability],
    canReadTasks: enabled,
    canMutateTasks: enabled,
    canReadAgents: enabled,
    canMutateAgents: enabled,
    canReadAutomations: enabled,
    canMutateAutomations: enabled,
  };
}

export class TasksWebCapabilityUnavailableError extends Schema.TaggedError<TasksWebCapabilityUnavailableError>()(
  "TasksWebCapabilityUnavailableError",
  { operation: Schema.String, reason: Schema.String },
) {
  override get message(): string {
    return `Tasks operation '${this.operation}' is unavailable: ${this.reason}`;
  }
}
