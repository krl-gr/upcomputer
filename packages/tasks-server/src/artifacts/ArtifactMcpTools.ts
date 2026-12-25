import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import {
  ARTIFACT_MAX_ASSET_BYTES,
  ArtifactConflict,
  ArtifactId,
  artifactMarkdownLink,
  parseArtifactHref,
  TaskError,
  type Artifact,
  type ArtifactAssetInput,
} from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";

import {
  latestActiveRun,
  makeIsServerInternalPath,
  McpInvocationContext,
  McpToolAccess,
  noteToolFailure,
  ProjectStoreV2,
  resultToolkitRegistration,
  ThreadManagementService,
} from "../../../../apps/server/src/extensionApi.ts";
import { toolFailureCode } from "../mcp/toolFailureCode.ts";
import { BotService } from "../bots/BotService.ts";
import { TaskRepository } from "../persistence/TaskRepository.ts";
import { ArtifactService, type ArtifactOrigin } from "./ArtifactService.ts";
import { ArtifactToolkit } from "./ArtifactToolDefinitions.ts";

const DEFAULT_LIST_LIMIT = 30;
const isTaskError = Schema.is(TaskError);
const isConflict = Schema.is(ArtifactConflict);
const fail = (message: string) => new TaskError({ message });

const reply = (value: unknown, isError = false) =>
  new McpSchema.CallToolResult({
    isError,
    content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
  });

const result = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.tapError((cause) => noteToolFailure(toolFailureCode(cause))),
    Effect.match({
      onFailure: (cause) =>
        isConflict(cause)
          ? reply(
              {
                error: "version_conflict",
                message: `${cause.message} Redo your change on the content and data below, then call artifact_update with baseVersion ${cause.currentVersion}.`,
                currentVersion: cause.currentVersion,
                data: cause.data,
                content: cause.content,
              },
              true,
            )
          : reply(
              isTaskError(cause)
                ? cause.message
                : "Up.computer couldn't read or save this artifact. Try again.",
              true,
            ),
      onSuccess: (value) => reply(value),
    }),
  );

const given = <T>(value: T | null | undefined) => value ?? undefined;

/** Agents pass back the link they were given as often as the id in it. */
const reference = (value: string) =>
  parseArtifactHref(value.trim()) ?? { id: ArtifactId.make(value.trim()), version: null };

const saved = (artifact: Artifact) => ({
  id: artifact.id,
  version: artifact.currentVersion,
  title: artifact.title,
  link: artifactMarkdownLink({ id: artifact.id, version: null }, artifact.title),
});

const described = ({ sourceRunId: _run, ...artifact }: Artifact) => ({
  ...artifact,
  link: artifactMarkdownLink({ id: artifact.id, version: null }, artifact.title),
});

const handlers = McpToolAccess.toLayer(
  ArtifactToolkit,
  Effect.gen(function* () {
    const artifacts = yield* ArtifactService;
    const bots = yield* BotService;
    const repository = yield* TaskRepository;
    const projects = yield* ProjectStoreV2;
    const threads = yield* ThreadManagementService;
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const isServerInternalPath = yield* makeIsServerInternalPath;

    /** The calling chat, and who its agent is to the person: a bot, a worker or just the agent. */
    const writer = Effect.fn("ArtifactMcpTools.writer")(function* () {
      const { thread: caller } = yield* McpInvocationContext;
      if (caller === undefined)
        return yield* fail("Artifacts can only be changed from an Up.computer chat.");
      const { threadId } = caller;
      const records = yield* threads.getThreadRecords(threadId, ["runs"]);
      if (records.thread.interactionMode === "plan")
        return yield* fail("Artifacts can't be changed in plan mode.");
      const bot = yield* bots.forThread(threadId);
      const run = yield* repository.findLatestAgentRunByThreadId({ threadId });
      const worker =
        bot === null && Option.isSome(run)
          ? Option.getOrUndefined(yield* repository.getAgentById({ id: run.value.agentId }))
          : undefined;
      const author: ArtifactOrigin["author"] =
        bot !== null
          ? { kind: "bot", id: bot.agent.id, name: bot.agent.name }
          : worker !== undefined
            ? { kind: "worker", id: worker.id, name: worker.name }
            : {
                kind: "agent",
                id: null,
                name:
                  PROVIDER_DISPLAY_NAMES[ProviderDriverKind.make(caller.providerInstanceId)] ??
                  "Agent",
              };
      return {
        thread: records.thread,
        origin: { author, threadId, runId: latestActiveRun(records)?.id ?? null },
      };
    });

    const readAsset = Effect.fn("ArtifactMcpTools.readAsset")(function* (
      input: {
        readonly name: string;
        readonly path?: string | null | undefined;
        readonly base64?: string | null | undefined;
      },
      fullAccess: boolean,
    ) {
      if (input.base64) return { name: input.name, base64: input.base64 };
      if (!input.path) return yield* fail(`Pass a path or base64 for ${input.name}.`);
      // The server reads the file for the agent, which must not see more than its chat allows.
      if (!fullAccess)
        return yield* fail(
          `Pass base64 for ${input.name}: only full-access chats may pass a path.`,
        );
      const unreadable = fail(`${input.path} can't be read. Pass the absolute path of a file.`);
      if (!path.isAbsolute(input.path)) return yield* unreadable;
      const realPath = yield* fileSystem
        .realPath(input.path)
        .pipe(Effect.mapError(() => unreadable));
      const info = yield* fileSystem.stat(realPath).pipe(Effect.mapError(() => unreadable));
      if (info.type !== "File" || (yield* isServerInternalPath(realPath))) return yield* unreadable;
      if (Number(info.size) > ARTIFACT_MAX_ASSET_BYTES)
        return yield* fail(`${input.path} is over ${ARTIFACT_MAX_ASSET_BYTES / 1024 / 1024} MB.`);
      const bytes = yield* fileSystem.readFile(realPath).pipe(Effect.mapError(() => unreadable));
      return { name: input.name, base64: Buffer.from(bytes).toString("base64") };
    });
    const readAssets = (
      inputs: ReadonlyArray<Parameters<typeof readAsset>[0]> | null | undefined,
      runtimeMode: string,
    ): Effect.Effect<ReadonlyArray<ArtifactAssetInput> | undefined, TaskError> =>
      inputs == null
        ? Effect.undefined
        : Effect.forEach(inputs, (input) => readAsset(input, runtimeMode === "full-access"));

    const write = { linkedCallers: { refused: "change this environment's artifacts" } } as const;

    return {
      artifact_create: McpToolAccess.writes(
        (input) =>
          result(
            Effect.gen(function* () {
              const { thread, origin } = yield* writer();
              const projectId = input.projectId
                ? ProjectId.make(input.projectId)
                : thread.projectId;
              if (Option.isNone(yield* projects.getShell(projectId)))
                return yield* fail(`There is no project with the id ${projectId}.`);
              return saved(
                yield* artifacts.create(
                  {
                    projectId,
                    title: input.title,
                    kind: input.kind,
                    content: input.content,
                    data: given(input.data),
                    tags: given(input.tags),
                    assets: yield* readAssets(input.assets, thread.runtimeMode),
                    summary: given(input.summary),
                  },
                  origin,
                ),
              );
            }),
          ),
        write,
      ),
      artifact_get: McpToolAccess.reads((input) =>
        result(
          Effect.gen(function* () {
            const link = reference(input.id);
            const artifact = yield* artifacts.get(link.id);
            const {
              content,
              artifactId: _id,
              ...version
            } = yield* artifacts.version(
              link.id,
              input.version ?? link.version ?? artifact.currentVersion,
            );
            return {
              ...described(artifact),
              ...version,
              assets: version.assets.map(({ name, size }) => ({ name, size })),
              ...(input.includeContent === true ? { content } : {}),
            };
          }),
        ),
      ),
      artifact_update: McpToolAccess.writes(
        (input) =>
          result(
            Effect.gen(function* () {
              const { thread, origin } = yield* writer();
              return saved(
                yield* artifacts.update(
                  {
                    id: reference(input.id).id,
                    baseVersion: input.baseVersion,
                    title: given(input.title),
                    tags: given(input.tags),
                    content: given(input.content),
                    data: given(input.data),
                    state: given(input.state),
                    assets: yield* readAssets(input.assets, thread.runtimeMode),
                    summary: given(input.summary),
                  },
                  origin,
                ),
              );
            }),
          ),
        write,
      ),
      artifact_list: McpToolAccess.reads((input) =>
        result(
          Effect.gen(function* () {
            const found = yield* artifacts.list({
              ...(input.projectId ? { projectId: ProjectId.make(input.projectId) } : {}),
              tags: given(input.tags),
              query: given(input.query),
              includeArchived: given(input.includeArchived),
              limit: input.limit ?? DEFAULT_LIST_LIMIT,
            });
            return { artifacts: found.map(described) };
          }),
        ),
      ),
      artifact_versions: McpToolAccess.reads((input) =>
        result(
          Effect.map(artifacts.versions(reference(input.id).id), (versions) => ({
            versions: versions.map(({ artifactId: _id, ...version }) => version),
          })),
        ),
      ),
      artifact_archive: McpToolAccess.writes(
        (input) =>
          result(
            Effect.gen(function* () {
              yield* writer();
              const artifact = yield* artifacts.setArchived(reference(input.id).id, input.archived);
              return { ...saved(artifact), archived: artifact.archivedAt !== null };
            }),
          ),
        write,
      ),
    };
  }),
);

export const ArtifactMcpToolsLive = resultToolkitRegistration(ArtifactToolkit, handlers);
