import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import {
  ARTIFACTS_RPC_METHODS as M,
  ARTIFACTS_RPC_NAMESPACE,
  ArtifactsRpcGroup,
} from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { defineNamespacedRpcContribution } from "../../../../apps/server/src/extensionApi.ts";
import { ARTIFACT_PERSON, ArtifactService } from "./ArtifactService.ts";
import { ArtifactThumbnails } from "./ArtifactThumbnails.ts";

export const ARTIFACTS_RPC_CONTRIBUTION = defineNamespacedRpcContribution({
  id: "artifacts-rpc-v1",
  ownerId: "upcomputer.tasks",
  version: 1,
  namespace: ARTIFACTS_RPC_NAMESPACE,
  group: ArtifactsRpcGroup,
  requiredScopes: {
    [M.list]: AuthOrchestrationReadScope,
    [M.get]: AuthOrchestrationReadScope,
    [M.getVersion]: AuthOrchestrationReadScope,
    [M.listVersions]: AuthOrchestrationReadScope,
    [M.thumbnail]: AuthOrchestrationReadScope,
    [M.asset]: AuthOrchestrationReadScope,
    [M.subscribe]: AuthOrchestrationReadScope,
    [M.create]: AuthOrchestrationOperateScope,
    [M.update]: AuthOrchestrationOperateScope,
    [M.restoreVersion]: AuthOrchestrationOperateScope,
    [M.updateState]: AuthOrchestrationOperateScope,
    [M.setArchived]: AuthOrchestrationOperateScope,
  },
  handlers: () =>
    ArtifactsRpcGroup.toLayer(
      ArtifactsRpcGroup.of({
        [M.list]: (input) => Effect.flatMap(ArtifactService, (artifacts) => artifacts.list(input)),
        [M.get]: ({ id }) => Effect.flatMap(ArtifactService, (artifacts) => artifacts.get(id)),
        [M.getVersion]: ({ id, version }) =>
          Effect.flatMap(ArtifactService, (artifacts) => artifacts.version(id, version)),
        [M.listVersions]: ({ id }) =>
          Effect.flatMap(ArtifactService, (artifacts) => artifacts.versions(id)),
        [M.create]: (input) =>
          Effect.flatMap(ArtifactService, (artifacts) => artifacts.create(input, ARTIFACT_PERSON)),
        [M.update]: (input) =>
          Effect.flatMap(ArtifactService, (artifacts) => artifacts.update(input, ARTIFACT_PERSON)),
        [M.restoreVersion]: (input) =>
          Effect.flatMap(ArtifactService, (artifacts) => artifacts.restore(input, ARTIFACT_PERSON)),
        [M.updateState]: (input) =>
          Effect.flatMap(ArtifactService, (artifacts) => artifacts.updateState(input)),
        [M.setArchived]: ({ id, archived }) =>
          Effect.flatMap(ArtifactService, (artifacts) => artifacts.setArchived(id, archived)),
        [M.thumbnail]: (input) =>
          Effect.flatMap(ArtifactThumbnails, (thumbnails) => thumbnails.get(input)),
        [M.asset]: ({ id, version, name }) =>
          Effect.flatMap(ArtifactService, (artifacts) => artifacts.asset(id, version, name)),
        [M.subscribe]: () =>
          Stream.unwrap(Effect.map(ArtifactService, (artifacts) => artifacts.changes)),
      }),
    ),
});
