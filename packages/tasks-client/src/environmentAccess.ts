import { TASKS_RPC_METHODS } from "@t3tools/tasks-contracts/v1";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describeError } from "@t3tools/client-runtime/errors";
import { EnvironmentRpcUnavailableError, isRpcClientError } from "@t3tools/client-runtime/rpc";
import { EnvironmentAuthorizationError } from "@t3tools/contracts/auth";
import * as Schema from "effect/Schema";

import {
  createTasksWebRpcClient,
  resolveTasksWebAccess,
  type TasksWebAccess,
  type TasksWebAvailability,
  type TasksWebRpcClient,
  type TasksWebRpcRequest,
} from "./rpc/index.ts";
import { isUnknownMethodError } from "./rpc/unknownMethod.ts";

// The first check often runs while the connection is still coming up, and the sidebar holds
// Threads for a computer's first bot list until it answers, so the first retries come soon.
const FIRST_RETRY_MS = 250;
const RETRY_WHILE_DISCONNECTED_MS = 2_000;
const RETRY_AFTER_FAILURE_MAX_MS = 30_000;
/** A server that fails this many checks in a row, about two seconds, is not just starting up. */
const FAILURES_UNTIL_SETTLED = 4;
const isEnvironmentRpcUnavailable = Schema.is(EnvironmentRpcUnavailableError);
const isAccessDenied = Schema.is(EnvironmentAuthorizationError);

/** Says nothing about the server, so it never counts as one of its failures. */
const isLostConnection = (error: unknown) =>
  isEnvironmentRpcUnavailable(error) ||
  isRpcClientError(error) ||
  describeError(error).kind === "disconnected";

interface Check {
  readonly availability: TasksWebAvailability;
  readonly reason?: string;
  /** Checks in a row that failed the same way: the connection was lost, or the server failed. */
  readonly failures: number;
  readonly lost: boolean;
  /** The next read asks the server. */
  readonly due: boolean;
}

const UNCHECKED: Check = { availability: "loading", failures: 0, lost: false, due: true };

/** What a failed check leaves: the state to show meanwhile, and the wait before the next one. */
function afterFailure(check: Check, error: unknown): readonly [Check, number | null] {
  const answered = { failures: 0, lost: false, due: false };
  // Only an update teaches the server the method.
  if (isUnknownMethodError(error)) return [{ ...answered, availability: "unavailable" }, null];
  if (isAccessDenied(error)) {
    const reason = "This device is not allowed to use Tasks on this computer.";
    return [{ ...answered, availability: "failed", reason }, RETRY_AFTER_FAILURE_MAX_MS];
  }
  const lost = isLostConnection(error);
  const before = check.lost === lost ? check.failures : 0;
  const failures = before + 1;
  return [
    {
      availability: !lost && failures >= FAILURES_UNTIL_SETTLED ? "failed" : "loading",
      failures,
      lost,
      due: false,
    },
    Math.min(
      FIRST_RETRY_MS * 2 ** before,
      lost ? RETRY_WHILE_DISCONNECTED_MS : RETRY_AFTER_FAILURE_MAX_MS,
    ),
  ];
}

/**
 * Asks each environment's server on the first read and keeps its answer. A check without one runs
 * again: on the first read after a short wait, or slowly by itself once it settled as failed.
 */
function createServerCheck(
  request: (environmentId: EnvironmentId) => Promise<unknown>,
  onChange: () => void,
) {
  const checks = new Map<EnvironmentId, Check>();

  const ask = (environmentId: EnvironmentId, before: Check) => {
    const running = { ...before, due: false };
    checks.set(environmentId, running);
    // Views reload on a change, so a repeated check that ends the same tells them nothing.
    const settle = (check: Check) => {
      checks.set(environmentId, check);
      if (check.availability !== before.availability) onChange();
    };
    request(environmentId).then(
      () => settle({ ...UNCHECKED, availability: "enabled", due: false }),
      (error: unknown) => {
        const [check, delay] = afterFailure(before, error);
        settle(check);
        if (delay === null) return;
        setTimeout(() => {
          if (check.availability === "failed") {
            ask(environmentId, check);
            return;
          }
          checks.set(environmentId, { ...check, due: true });
          onChange();
        }, delay);
      },
    );
    return running;
  };

  return (environmentId: EnvironmentId): Check => {
    const known = checks.get(environmentId) ?? UNCHECKED;
    return known.due ? ask(environmentId, known) : known;
  };
}

export interface TasksEnvironmentAccess {
  /** What the Tasks UI may do in an environment; starts the check on first read. */
  readonly readAccess: (environmentId: EnvironmentId) => TasksWebAccess;
  /** The environment's Tasks client; every call checks the current access first. */
  readonly readClient: (environmentId: EnvironmentId) => TasksWebRpcClient;
  /**
   * Whether the server has the planner's schedule methods (tasks RPC version
   * 13), asked once like the group probe. Older servers get the table only.
   */
  readonly readPlannerAvailability: (environmentId: EnvironmentId) => TasksWebAvailability;
  /** Calls the listener whenever an environment's Tasks access, or the planner's, is decided. */
  readonly subscribe: (listener: () => void) => () => void;
  /** Changes whenever an environment's Tasks access is decided. */
  readonly revision: () => number;
}

/**
 * Whether each environment's server serves the Tasks RPC group, the v2 replacement for V1's
 * product-manifest gate, and one Tasks client per environment. `requestFor` is the app's
 * transport: an environment's current session. A server without the tasks feature rejects the
 * method.
 */
export function createTasksEnvironmentAccess(
  requestFor: (environmentId: EnvironmentId) => TasksWebRpcRequest,
): TasksEnvironmentAccess {
  const clients = new Map<EnvironmentId, TasksWebRpcClient>();
  const listeners = new Set<() => void>();
  let revision = 0;

  const notify = () => {
    revision += 1;
    for (const listener of listeners) listener();
  };

  const checkTasks = createServerCheck(
    (environmentId) =>
      requestFor(environmentId)((client) => client[TASKS_RPC_METHODS.runCounts]({})),
    notify,
  );
  const checkPlanner = createServerCheck((environmentId) => {
    const today = new Date().toLocaleDateString("en-CA");
    return requestFor(environmentId)((client) =>
      client[TASKS_RPC_METHODS.scheduleRange]({ from: today, to: today }),
    );
  }, notify);

  const readAccess = (environmentId: EnvironmentId) =>
    resolveTasksWebAccess(checkTasks(environmentId));

  return {
    readAccess,
    readClient: (environmentId) => {
      let client = clients.get(environmentId);
      if (client === undefined) {
        client = createTasksWebRpcClient(requestFor(environmentId), {
          getAccess: () => readAccess(environmentId),
        });
        clients.set(environmentId, client);
      }
      return client;
    },
    readPlannerAvailability: (environmentId) => checkPlanner(environmentId).availability,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    revision: () => revision,
  };
}
