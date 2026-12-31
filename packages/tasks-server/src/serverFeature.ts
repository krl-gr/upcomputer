import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import {
  defineExperimentalServerFeature,
  eraseExperimentalServerLayer,
  forkParked,
  PeerForwarding,
  PeerLinks,
  PeerMcpClient,
} from "../../../apps/server/src/extensionApi.ts";
import { TaskAgentOrchestrationInstructionsLive } from "./agents/TaskAgentOrchestrationInstructions.ts";
import { TaskChatToolHintsLive } from "./tools/TaskChatToolHints.ts";
import * as RemoteTaskAgentRuns from "./agents/RemoteTaskAgentRuns.ts";
import { TaskAgentService, TaskAgentServiceLive } from "./agents/TaskAgentService.ts";
import { TaskSourceWakeLive } from "./agents/TaskSourceWake.ts";
import { TaskAutomationServiceLive } from "./automations/TaskAutomationService.ts";
import { TaskToolContextResolverLive } from "./context/TaskToolContextResolver.ts";
import { InboxProjectLive } from "./inbox/InboxProject.ts";
import {
  InstructionUpdatesService,
  InstructionUpdatesServiceLive,
} from "./instructionUpdates/InstructionUpdatesService.ts";
import { TaskMcpToolsLive } from "./mcp/TaskMcpTools.ts";
import {
  AllChatsInstructionsLive,
  ProjectAllChatsLive,
  TASK_MIGRATION_CONTRIBUTION,
  TaskPromptSettingsStoreLive,
  TaskRepositoryLive,
} from "./persistence/index.ts";
import { retryOperational } from "./retryOperational.ts";
import { TASK_RPC_CONTRIBUTIONS } from "./rpc/contributions.ts";
import { TaskReminderSweeperLive } from "./schedule/TaskReminderSweeper.ts";
import { TaskScheduleServiceLive } from "./schedule/TaskScheduleService.ts";
import { TaskToolServiceLive } from "./tools/TaskToolService.ts";
import { TaskFeatureCountsLive } from "./telemetry/featureCounts.ts";
import * as Bots from "./bots/BotService.ts";
import * as BotMentions from "./bots/BotMentions.ts";
import { BotContextLive, BOTS_RPC_CONTRIBUTION } from "./bots/contributions.ts";
import { BotMcpToolsLive } from "./bots/BotMcpTools.ts";
import { ArtifactMcpToolsLive } from "./artifacts/ArtifactMcpTools.ts";
import * as ArtifactGuestLinks from "./artifacts/ArtifactGuestLinks.ts";
import { ARTIFACT_GUEST_HTTP_ROUTES } from "./artifacts/artifactGuestHttp.ts";
import * as Artifacts from "./artifacts/ArtifactService.ts";
import * as RemoteArtifacts from "./artifacts/RemoteArtifacts.ts";
import * as ArtifactThumbnails from "./artifacts/ArtifactThumbnails.ts";
import { ARTIFACTS_RPC_CONTRIBUTION } from "./artifacts/contributions.ts";

const TASKS_FEATURE_ID = "upcomputer.tasks";

/** Links to other computers: the server's own instances, since layers memoize by reference. */
const peersLive = PeerForwarding.layer.pipe(
  Layer.provideMerge(PeerMcpClient.layer),
  Layer.provideMerge(PeerLinks.layer),
);

const taskAgentsLive = TaskAgentServiceLive.pipe(
  Layer.provideMerge(RemoteTaskAgentRuns.layer.pipe(Layer.provide(peersLive))),
  Layer.provideMerge(Layer.mergeAll(TaskRepositoryLive, TaskPromptSettingsStoreLive)),
  Layer.provide(AllChatsInstructionsLive),
);

export const TaskServicesLive = TaskToolServiceLive.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      TaskToolContextResolverLive,
      TaskAutomationServiceLive,
      TaskSourceWakeLive,
      InboxProjectLive,
      TaskScheduleServiceLive,
      BotMentions.layer.pipe(Layer.provideMerge(Bots.layer)),
      InstructionUpdatesServiceLive,
      Layer.mergeAll(ArtifactThumbnails.layer, ArtifactGuestLinks.layer).pipe(
        Layer.provideMerge(Artifacts.layer),
      ),
      RemoteArtifacts.layer.pipe(Layer.provide(peersLive)),
    ),
  ),
  Layer.provideMerge(taskAgentsLive),
);

/** After activation, settles runs that ended while the server was down and starts due agents. */
const TaskRecoveryLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const agents = yield* TaskAgentService;
    yield* forkParked(retryOperational(agents.recover, { operation: "recover-task-agents" }));
  }),
);

/** After activation, records entries this build added and applies them when the install asks for that. */
const InstructionUpdatesSyncLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const updates = yield* InstructionUpdatesService;
    yield* forkParked(retryOperational(updates.sync, { operation: "sync-instruction-updates" }));
  }),
);

/** Tasks, task agents, automations, artifacts and instructions: the first UpComputer product feature. */
export const TASKS_SERVER_FEATURE = defineExperimentalServerFeature({
  id: TASKS_FEATURE_ID,
  version: 1,
  migrations: [TASK_MIGRATION_CONTRIBUTION],
  layers: [
    {
      id: "tasks-services",
      ownerId: TASKS_FEATURE_ID,
      version: 1,
      layer: eraseExperimentalServerLayer(
        Layer.mergeAll(
          TaskRecoveryLive,
          InstructionUpdatesSyncLive,
          TaskReminderSweeperLive,
          TaskAgentOrchestrationInstructionsLive,
          TaskChatToolHintsLive,
          BotContextLive,
          TaskFeatureCountsLive,
          ProjectAllChatsLive.pipe(Layer.provide(AllChatsInstructionsLive)),
        ).pipe(Layer.provideMerge(TaskServicesLive)),
      ),
    },
  ],
  mcpTools: [
    {
      id: "task-tools",
      ownerId: TASKS_FEATURE_ID,
      version: 1,
      layer: eraseExperimentalServerLayer(
        Layer.mergeAll(TaskMcpToolsLive, BotMcpToolsLive, ArtifactMcpToolsLive),
      ),
    },
  ],
  rpc: [...TASK_RPC_CONTRIBUTIONS, BOTS_RPC_CONTRIBUTION, ARTIFACTS_RPC_CONTRIBUTION],
  httpRoutes: ARTIFACT_GUEST_HTTP_ROUTES,
});
