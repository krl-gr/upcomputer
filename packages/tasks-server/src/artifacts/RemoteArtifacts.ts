import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { artifactHref, artifactMarkdownLink, TaskError } from "@t3tools/tasks-contracts/v1";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";

import {
  type McpInvocationContext,
  PeerForwarding,
  PeerLinks,
} from "../../../../apps/server/src/extensionApi.ts";
import { ArtifactToolkit } from "./ArtifactToolDefinitions.ts";

/**
 * How long a call may take. A computer that fell asleep mid-call never closes the connection, so
 * without this the agent's call would hang.
 */
const CALL_LIMIT = Duration.seconds(45);

const JsonObject = Schema.Record(Schema.String, Schema.Json);
type JsonObject = typeof JsonObject.Type;

/** An artifact tool there. Here its result is the MCP answer; from there it comes as its JSON. */
const there = <const Name extends keyof typeof ArtifactToolkit.tools>(name: Name) =>
  Tool.make(name, {
    parameters: ArtifactToolkit.tools[name].parametersSchema,
    success: JsonObject,
    failure: OrchestratorMcpFailure,
    failureMode: "return",
  });

const READS = {
  artifact_get: there("artifact_get"),
  artifact_versions: there("artifact_versions"),
} as const;
const WRITES = {
  artifact_update: there("artifact_update"),
  artifact_archive: there("artifact_archive"),
} as const;
const TOOLS = { ...READS, ...WRITES };
type ToolName = keyof typeof TOOLS;

const fail = (message: string) => new TaskError({ message });

/** Names the computer in what came back: its own links and ids mean itself there. */
const named = (environmentId: EnvironmentId, computer: string, result: JsonObject) => {
  const { id, title } = result;
  if (typeof id !== "string") return { ...result, computer };
  const link = { id, version: null, environmentId };
  return {
    ...result,
    id: artifactHref(link),
    ...(typeof title === "string" ? { link: artifactMarkdownLink(link, title) } : {}),
    computer,
  };
};

/** Runs artifact tools on the linked computer a link names, through this computer's link to it. */
export class RemoteArtifacts extends Context.Service<
  RemoteArtifacts,
  {
    readonly call: <Name extends ToolName>(
      scope: McpInvocationContext["Service"],
      environmentId: EnvironmentId,
      name: Name,
      params: Tool.Parameters<(typeof TOOLS)[Name]>,
    ) => Effect.Effect<Record<string, unknown>, TaskError>;
  }
>()("@t3tools/tasks-server/artifacts/RemoteArtifacts") {}

const make = Effect.gen(function* () {
  const forwarding = yield* PeerForwarding.PeerForwarding;
  const links = yield* PeerLinks.PeerLinks;

  /** Asked only after a refusal: whether that computer is from before artifacts over a link. */
  const isOlder = (environmentId: EnvironmentId) =>
    links.resolve(environmentId).pipe(
      Effect.map(({ capabilities }) => capabilities.linkedArtifacts !== true),
      Effect.orElseSucceed(() => false),
    );

  const call: RemoteArtifacts["Service"]["call"] = Effect.fn("RemoteArtifacts.call")(
    function* (scope, environmentId, name, params) {
      const writes = name in WRITES;
      const link = yield* links
        .get(environmentId)
        .pipe(Effect.mapError(({ message }) => fail(message)));
      if (Option.isNone(link))
        return yield* fail(
          "This artifact is on another computer that this one is not linked to, so it can't be opened from here. Ask the person to link the two computers in Settings, Environments, Linked environments.",
        );
      const { label, access } = link.value;
      if (writes && access !== "full-access")
        return yield* fail(
          `This artifact is on ${label}, and the link to it doesn't allow changes there. Nothing was saved. Ask the person to link ${label} again with full access in Settings, Environments, Linked environments.`,
        );
      const result = yield* forwarding.call(scope, TOOLS[name], environmentId, params).pipe(
        Effect.catch((error) =>
          Effect.gen(function* () {
            // An older one reads artifacts for a linked computer, but takes no changes from it.
            if ((writes || error.code === "invalid_request") && (yield* isOlder(environmentId)))
              return yield* fail(
                `${label} runs an older version of Up.computer that can't ${writes ? "change" : "open"} its artifacts from another computer. Ask the person to update Up.computer on ${label}.`,
              );
            return yield* fail(error.message);
          }),
        ),
        Effect.timeoutOrElse({
          duration: CALL_LIMIT,
          orElse: () =>
            Effect.fail(
              fail(
                `${label} stopped answering. ${writes ? "The change may still have been saved there: read the artifact before you try again. " : ""}If it keeps failing, tell the person ${label} can't be reached.`,
              ),
            ),
        }),
      );
      return named(environmentId, label, result as JsonObject);
    },
  );

  return RemoteArtifacts.of({ call });
});

export const layer = Layer.effect(RemoteArtifacts, make);
