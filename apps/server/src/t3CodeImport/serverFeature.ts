import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import {
  T3_CODE_IMPORT_RPC_METHODS as M,
  T3_CODE_IMPORT_RPC_NAMESPACE,
  T3CodeImportRpcGroup,
} from "@t3tools/contracts/t3CodeImport";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import {
  defineExperimentalServerFeature,
  defineNamespacedRpcContribution,
  eraseExperimentalServerLayer,
} from "../extensionApi.ts";
import { layerEventSink } from "../orchestration-v2/runtimeLayer.ts";
import * as T3CodeImport from "./T3CodeImport.ts";

const T3_CODE_IMPORT_FEATURE_ID = "upcomputer.t3-code-import";

/** Copies projects, threads, settings and shortcuts from T3 Code on this computer. */
export const T3_CODE_IMPORT_SERVER_FEATURE = defineExperimentalServerFeature({
  id: T3_CODE_IMPORT_FEATURE_ID,
  version: 1,
  layers: [
    {
      id: "t3-code-import",
      ownerId: T3_CODE_IMPORT_FEATURE_ID,
      version: 1,
      // The runtime keeps its event sink to itself; memoized, this is the same one.
      layer: eraseExperimentalServerLayer(T3CodeImport.layer.pipe(Layer.provide(layerEventSink))),
    },
  ],
  rpc: [
    defineNamespacedRpcContribution({
      id: "t3-code-import-rpc-v1",
      ownerId: T3_CODE_IMPORT_FEATURE_ID,
      version: 1,
      namespace: T3_CODE_IMPORT_RPC_NAMESPACE,
      group: T3CodeImportRpcGroup,
      // `clientRpcRequiredScopes` asks for more when a start also brings settings.
      requiredScopes: {
        [M.watch]: AuthOrchestrationReadScope,
        [M.scan]: AuthOrchestrationOperateScope,
        [M.start]: AuthOrchestrationOperateScope,
        [M.stop]: AuthOrchestrationOperateScope,
        [M.clear]: AuthOrchestrationOperateScope,
        [M.dismiss]: AuthOrchestrationOperateScope,
      },
      handlers: () =>
        T3CodeImportRpcGroup.toLayer(
          Effect.map(T3CodeImport.T3CodeImport, (service) =>
            T3CodeImportRpcGroup.of({
              [M.watch]: () => service.watch,
              [M.scan]: service.scan,
              [M.start]: service.start,
              [M.stop]: () => service.stop,
              [M.clear]: () => service.clear,
              [M.dismiss]: () => service.dismiss,
            }),
          ),
        ),
    }),
  ],
});
