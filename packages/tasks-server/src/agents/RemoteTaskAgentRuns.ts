import type { TaskAgentRunId } from "@t3tools/tasks-contracts/v1";
import type {
  EnvironmentId,
  ProjectId,
  RunId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { canonicalJsonDigest } from "@t3tools/contracts/canonicalDigest";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  OrchestratorMcpCapabilitiesInput,
  OrchestratorMcpCapabilitiesResult,
  OrchestratorMcpFailure,
  type OrchestratorMcpThreadTimelineItem,
} from "@t3tools/contracts/orchestratorMcp";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";

import {
  McpInvocationContext,
  PeerForwarding,
  PeerLinks,
  ProjectStoreV2,
  ProjectToolkit,
  ProviderRegistry,
  RepositoryIdentityResolver,
  ServerEnvironment,
} from "../../../../apps/server/src/extensionApi.ts";
import type { RunModes } from "./runModes.ts";

/** The longest first message `t3_thread_launch` takes. */
const MESSAGE_MAX_LENGTH = 120_000;
const TEXT_PAGE_LENGTH = 20_000;

/**
 * A linked computer refused, or could not be asked. Trying again only helps when it is not
 * `final`; `answered` tells a computer that failed the start itself from one that is away.
 */
export class RemoteComputerError extends Schema.TaggedError<RemoteComputerError>()(
  "RemoteComputerError",
  { message: Schema.String, final: Schema.Boolean, answered: Schema.Boolean },
) {}

/** Where a run works. */
export interface RemoteRunTarget {
  readonly runId: TaskAgentRunId;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

export type RemoteRunState =
  | { readonly type: "working"; readonly questions: ReadonlyArray<RuntimeRequestId> }
  | {
      readonly type: "ended";
      /** The turn there with the final answer. */
      readonly turnId: RunId;
      readonly status: "completed" | "failed" | "interrupted";
    };

export interface RemoteRunReply {
  readonly turnId: RunId | null;
  readonly text: string;
}

/** Runs a task agent's chat on a linked computer, through this computer's link to it. */
export class RemoteTaskAgentRuns extends Context.Service<
  RemoteTaskAgentRuns,
  {
    /** What a linked computer is called here; None when it is not linked. */
    readonly computerName: (environmentId: EnvironmentId) => Effect.Effect<Option.Option<string>>;
    /**
     * Starts the run's chat there in the project that matches this one. Asking again for the
     * same run finds the chat it already started.
     */
    readonly launch: (input: {
      readonly runId: TaskAgentRunId;
      readonly environmentId: EnvironmentId;
      readonly projectId: ProjectId;
      readonly title: string;
      readonly modelSelection: ModelSelection;
      readonly modes: RunModes;
      readonly message: string;
    }) => Effect.Effect<ThreadId, RemoteComputerError>;
    /** Waits a while for the chat, and the work it delegated, to end; `questions` are those already seen. */
    readonly wait: (
      target: RemoteRunTarget,
      questions: ReadonlyArray<RuntimeRequestId>,
    ) => Effect.Effect<RemoteRunState, RemoteComputerError>;
    /** The agent's latest messages there, newest first, whole. */
    readonly replies: (
      target: RemoteRunTarget,
    ) => Effect.Effect<ReadonlyArray<RemoteRunReply>, RemoteComputerError>;
    /** Why a turn there failed, in its provider's words. */
    readonly failure: (
      target: RemoteRunTarget,
      turnId: RunId,
    ) => Effect.Effect<string | null, RemoteComputerError>;
    /** Stops the chat there as its Stop button does. */
    readonly stop: (target: RemoteRunTarget) => Effect.Effect<void, RemoteComputerError>;
  }
>()("@t3tools/tasks-server/agents/RemoteTaskAgentRuns") {}

/** `orchestrator_capabilities` there; its own declaration comes with the whole orchestrator toolkit. */
const CapabilitiesTool = Tool.make("orchestrator_capabilities", {
  parameters: OrchestratorMcpCapabilitiesInput,
  success: OrchestratorMcpCapabilitiesResult,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
});

const refused = (message: string) =>
  new RemoteComputerError({ message, final: true, answered: true });

const make = Effect.gen(function* () {
  const forwarding = yield* PeerForwarding.PeerForwarding;
  const links = yield* PeerLinks.PeerLinks;
  const providers = yield* ProviderRegistry;
  const projects = yield* ProjectStoreV2;
  const repositories = yield* RepositoryIdentityResolver;
  const hereId = yield* Effect.flatMap(ServerEnvironment, (here) => here.getEnvironmentId);

  /** No chat here acts for the run, so the link's own access is the limit, narrowed to `modes`. */
  const scopeOf = (runId: TaskAgentRunId, modes?: RunModes): McpInvocationContext["Service"] => ({
    environmentId: hereId,
    requestNamespace: `task-agent-run:${runId}`,
    thread: undefined,
    client: {
      sessionId: `task-agent-run:${runId}`,
      label: "Worker run",
      access: "full-access",
      ...(modes === undefined ? {} : { narrowedTo: modes }),
    },
    capabilities: new Set(["orchestration"]),
    issuedAt: 0,
  });

  const linkOf = (environmentId: EnvironmentId) =>
    links
      .get(environmentId)
      .pipe(
        Effect.mapError(
          ({ message }) => new RemoteComputerError({ message, final: false, answered: false }),
        ),
      );

  const computerName: RemoteTaskAgentRuns["Service"]["computerName"] = (environmentId) =>
    linkOf(environmentId).pipe(
      Effect.map(Option.map((link) => link.label)),
      Effect.orElseSucceed(() => Option.none<string>()),
    );

  const requireLink = Effect.fn("RemoteTaskAgentRuns.requireLink")(function* (
    environmentId: EnvironmentId,
  ) {
    const link = yield* linkOf(environmentId);
    if (Option.isSome(link)) return link.value;
    return yield* refused(
      "the computer it runs on is no longer linked to this one. Link it again in Settings, or choose another computer for this worker.",
    );
  });

  /** A lost connection is worth another try; a refusal is not, once the chat or the link is gone. */
  const following = <A>(
    environmentId: EnvironmentId,
    effect: Effect.Effect<A, OrchestratorMcpFailure>,
  ) =>
    effect.pipe(
      Effect.catch((error) =>
        requireLink(environmentId).pipe(
          Effect.andThen(
            new RemoteComputerError({
              message: error.message,
              final:
                error.code === "capability_denied" ||
                error.code === "thread_not_found" ||
                error.code === "run_not_found",
              answered: error.code !== "orchestration_error",
            }),
          ),
        ),
      ),
    );

  const starting = <A>(effect: Effect.Effect<A, OrchestratorMcpFailure>, answered: boolean) =>
    effect.pipe(
      Effect.mapError(
        ({ code, message }) =>
          new RemoteComputerError({ message, final: code !== "orchestration_error", answered }),
      ),
    );

  const matchProject = Effect.fn("RemoteTaskAgentRuns.matchProject")(function* (
    scope: McpInvocationContext["Service"],
    environmentId: EnvironmentId,
    label: string,
    projectId: ProjectId,
  ) {
    const here = Option.getOrNull(
      yield* projects.getShell(projectId).pipe(Effect.orElseSucceed(() => Option.none())),
    );
    if (here === null) return yield* refused("this task's project no longer exists here.");
    const key = (yield* repositories
      .resolve(here.workspaceRoot)
      .pipe(
        Effect.mapError(
          ({ message }) => new RemoteComputerError({ message, final: false, answered: false }),
        ),
      ))?.canonicalKey;
    const matches: Array<{ readonly id: ProjectId; readonly title: string }> = [];
    let cursor: number | null = 0;
    while (cursor !== null) {
      const listed: Tool.Success<typeof ProjectToolkit.tools.t3_project_list> = yield* starting(
        forwarding.call(scope, ProjectToolkit.tools.t3_project_list, environmentId, {
          cursor,
          limit: 100,
        }),
        false,
      );
      // A folder of several repositories has no identity of its own; its name is all both sides share.
      matches.push(
        ...listed.projects.filter((project) =>
          key === undefined
            ? !project.repositoryIdentity && project.title === here.title
            : project.repositoryIdentity?.canonicalKey === key,
        ),
      );
      cursor = listed.nextCursor;
    }
    const [match, ...others] = matches;
    if (match === undefined) {
      return yield* refused(
        key === undefined
          ? `"${here.title}" has no Git remote to match by, and ${label} has no project with that name. Add one there.`
          : `${label} has no project with this repository (${key}). Add it there.`,
      );
    }
    if (others.length > 0) {
      return yield* refused(
        `${label} has several projects that match "${here.title}": ${matches.map(({ title }) => title).join(", ")}. Keep only one of them there.`,
      );
    }
    return match.id;
  });

  /** The same provider there: the one with this id, else a ready one of the same kind. */
  const matchProvider = Effect.fn("RemoteTaskAgentRuns.matchProvider")(function* (
    scope: McpInvocationContext["Service"],
    environmentId: EnvironmentId,
    label: string,
    selection: ModelSelection,
  ) {
    const { providers: there } = yield* starting(
      forwarding.call(scope, CapabilitiesTool, environmentId, {}),
      false,
    );
    const here = (yield* providers.getProviders).find(
      ({ instanceId }) => instanceId === selection.instanceId,
    );
    const named = there.find(
      (provider) =>
        provider.providerInstanceId === selection.instanceId &&
        (here === undefined || provider.driverKind === here.driver),
    );
    const sameKind = there.filter((provider) => provider.driverKind === here?.driver);
    const chosen = named ?? sameKind.find((provider) => provider.canRunChildTask) ?? sameKind[0];
    if (chosen === undefined) {
      return yield* refused(
        `${label} doesn't have the provider this worker uses (${here?.displayName ?? selection.instanceId}). Set it up there.`,
      );
    }
    if (!chosen.canRunChildTask) {
      const reasons = chosen.constraints.map((reason) => reason.trim().replace(/[.\s]+$/u, ""));
      return yield* refused(
        `${chosen.displayName ?? chosen.providerInstanceId} can't run on ${label}: ${reasons.join("; ") || "it isn't ready"}. Check it in Settings there.`,
      );
    }
    return chosen.providerInstanceId;
  });

  const launch: RemoteTaskAgentRuns["Service"]["launch"] = Effect.fn("RemoteTaskAgentRuns.launch")(
    function* (input) {
      const { environmentId } = input;
      const { label } = yield* requireLink(environmentId);
      if (input.message.length > MESSAGE_MAX_LENGTH) {
        return yield* refused(
          `the task and the worker's instructions are too long to send to ${label} (${input.message.length} characters, at most ${MESSAGE_MAX_LENGTH}). Shorten the task's description or output.`,
        );
      }
      const scope = scopeOf(input.runId, input.modes);
      const projectId = yield* matchProject(scope, environmentId, label, input.projectId);
      const instanceId = yield* matchProvider(scope, environmentId, label, input.modelSelection);
      const launched = yield* starting(
        forwarding.call(scope, ProjectToolkit.tools.t3_thread_launch, environmentId, {
          projectId,
          title: input.title,
          modelSelection: { ...input.modelSelection, instanceId },
          ...input.modes,
          // Runs work in the project folder; without this the project's worktree default applies.
          workspaceStrategy: { type: "root" },
          message: input.message,
          clientRequestId: "launch",
        }),
        true,
      );
      return launched.threadId;
    },
  );

  const wait: RemoteTaskAgentRuns["Service"]["wait"] = Effect.fn("RemoteTaskAgentRuns.wait")(
    function* ({ runId, environmentId, threadId }, questions) {
      const waited = yield* following(
        environmentId,
        forwarding.waitForThread(
          scopeOf(runId),
          environmentId,
          { threadId, timeoutMs: Duration.toMillis("45 seconds"), untilDelegatedWorkSettled: true },
          canonicalJsonDigest([...questions].toSorted()),
        ),
      );
      const working = {
        type: "working",
        questions: waited.pendingQuestionRequestIds ?? [],
      } as const;
      if (waited.timedOut || waited.pendingQuestionRequestIds !== undefined) return working;
      if (waited.runId === null) return yield* refused("the chat there has nothing to follow.");
      const result = waited.resultRun ?? { runId: waited.runId, status: waited.status };
      switch (result.status) {
        case "completed":
        case "failed":
          return { type: "ended", turnId: result.runId, status: result.status };
        case "cancelled":
        case "interrupted":
        case "rolled_back":
          return { type: "ended", turnId: result.runId, status: "interrupted" };
        default:
          // Answered early without an end: look again, but not in a tight loop.
          yield* Effect.sleep("1 second");
          return working;
      }
    },
  );

  const wholeText = Effect.fn("RemoteTaskAgentRuns.wholeText")(function* (
    { runId, environmentId, threadId }: RemoteRunTarget,
    item: OrchestratorMcpThreadTimelineItem,
  ) {
    let text = item.text ?? "";
    let textOffset = item.textTruncated ? (item.nextTextOffset ?? null) : null;
    while (textOffset !== null) {
      const { items } = yield* following(
        environmentId,
        forwarding.readThread(scopeOf(runId), environmentId, {
          threadId,
          itemId: item.itemId,
          textOffset,
          maxCharsPerItem: TEXT_PAGE_LENGTH,
          runLimit: 1,
        }),
      );
      const part = items[0];
      if (part === undefined) break;
      text += part.text ?? "";
      textOffset = part.textTruncated ? (part.nextTextOffset ?? null) : null;
    }
    return text;
  });

  const newest = (
    { runId, environmentId, threadId }: RemoteRunTarget,
    view: "messages" | "activity",
  ) =>
    following(
      environmentId,
      forwarding.readThread(scopeOf(runId), environmentId, {
        threadId,
        view,
        limit: 20,
        maxCharsPerItem: TEXT_PAGE_LENGTH,
        runLimit: 1,
      }),
    ).pipe(Effect.map(({ items }) => items.toReversed()));

  const replies: RemoteTaskAgentRuns["Service"]["replies"] = (target) =>
    newest(target, "messages").pipe(
      Effect.flatMap((items) =>
        Effect.forEach(
          items.filter(({ type }) => type === "assistant_message"),
          (item) =>
            wholeText(target, item).pipe(Effect.map((text) => ({ turnId: item.runId, text }))),
        ),
      ),
    );

  const failure: RemoteTaskAgentRuns["Service"]["failure"] = (target, turnId) =>
    newest(target, "activity").pipe(
      Effect.map(
        (items) =>
          items.find((item) => item.type === "error" && item.runId === turnId)?.text?.trim() ||
          null,
      ),
    );

  const stop: RemoteTaskAgentRuns["Service"]["stop"] = ({ runId, environmentId, threadId }) =>
    following(
      environmentId,
      forwarding.interruptThread(scopeOf(runId), environmentId, {
        threadId,
        stop: true,
        reason: "The worker's run ended on the computer that owns the task.",
        clientRequestId: "stop",
      }),
    ).pipe(Effect.asVoid);

  return RemoteTaskAgentRuns.of({ computerName, launch, wait, replies, failure, stop });
});

export const layer = Layer.effect(RemoteTaskAgentRuns, make);
