/**
 * Build-time server extension API for UpComputer product features.
 *
 * Features define contributions with these helpers and use the core services
 * re-exported below. An entry point composes its features with
 * `composeExperimentalServerFeatures` and passes the result to `runCli` in
 * `binCli.ts`. Keep this module light: feature packages import it, so it must
 * not pull in `server.ts` or the CLI.
 */
export * from "./product/FeatureMigrations.ts";
export * from "./product/FeatureProjects.ts";
export * from "./product/HttpRouteContribution.ts";
export * from "./product/RpcContribution.ts";
export * from "./product/ServerProduct.ts";
export type { AnyProviderDriver, ProviderDriver } from "@t3tools/provider-core/server/driver";
export type { BuiltInDriversEnv } from "./provider/builtInDrivers.ts";
export { McpInvocationContext, hiddenFromOutsideClients } from "./mcp/McpInvocationContext.ts";
export * as McpToolAccess from "./mcp/McpToolAccess.ts";
export { registerToolSearchFilter } from "./mcp/McpToolExposure.ts";
export { resultToolkitRegistration } from "./mcp/McpHttpServer.ts";
export { PreviewAutomationBroker } from "./mcp/PreviewAutomationBroker.ts";
export { ServerEnvironment } from "./environment/ServerEnvironment.ts";
export { ProjectStoreV2 } from "./orchestration-v2/ProjectStore.ts";
export { ManagedProjectFolders } from "./project/ManagedProjectFolders.ts";
export { ThreadWorkspaceError, ThreadWorkspaceService } from "./project/ThreadWorkspaceService.ts";
export {
  isActiveRun,
  latestActiveRun,
  ThreadManagementService,
} from "./orchestration-v2/ThreadManagementService.ts";
export { ProviderRegistry } from "./provider/ProviderRegistry.ts";
export {
  namesOrchestrationTool,
  registerOrchestrationInstructionsResolver,
} from "@t3tools/provider-core/server/orchestrationInstructions";
export { setProjectUserInstructions } from "@t3tools/provider-core/server/userInstructions";
export { registerToolCallHintsResolver, type ToolCallHint } from "./provider/ToolCallHints.ts";
export {
  registerRestartContinuationGate,
  type RestartContinuationGate,
} from "./orchestration-v2/RestartContinuationGate.ts";
export { ServerSettingsService } from "./serverSettings.ts";
export { noteToolFailure } from "./mcp/noteToolFailure.ts";
export { AnalyticsService, type TelemetryMilestone } from "./telemetry/AnalyticsService.ts";
export { registerHeartbeatCounts } from "./telemetry/HeartbeatCounts.ts";
export {
  registerMessageNote,
  registerTurnContextResolver,
  TurnContextRefusal,
} from "./orchestration-v2/TurnContext.ts";
export { registerThreadProjectMoveGate } from "./orchestration-v2/ThreadProjectMoveGate.ts";
export { forkParked } from "./serverActivation.ts";
export {
  UPCOMPUTER_PRODUCT_FLAGS,
  UPSTREAM_PRODUCT_FLAGS,
  type ProductFlags,
} from "@t3tools/shared/productFlags";
export { BackgroundNotices } from "./background/BackgroundNotices.ts";
export { ServerConfig } from "./config.ts";
export { makeIsServerInternalPath } from "./auth/serverInternalPaths.ts";
export * as HtmlRender from "./htmlRender/HtmlRender.ts";
export * as PreviewBrowser from "./preview/PreviewBrowser.ts";
export * as PreviewBrowserHost from "./preview/PreviewBrowserHost.ts";
export * as PeerForwarding from "./peer/PeerForwarding.ts";
export * as PeerLinks from "./peer/PeerLinks.ts";
export * as PeerMcpClient from "./peer/PeerMcpClient.ts";
export { ProjectToolkit } from "./mcp/toolkits/project/tools.ts";
export { RepositoryIdentityResolver } from "./project/RepositoryIdentityResolver.ts";
export * as PayloadSigner from "./auth/PayloadSigner.ts";
export { CloudManagedEndpointRuntime } from "./cloud/ManagedEndpointRuntime.ts";
export { eventStreamResponse } from "./eventStreamResponse.ts";
