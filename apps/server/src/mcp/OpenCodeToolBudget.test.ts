import { describe, expect, it } from "@effect/vitest";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import { MCP_TOOL_EXPOSURE_HEADER } from "@t3tools/provider-core/server/mcpSession";
import { UPCOMPUTER_PRODUCT_FLAGS } from "@t3tools/shared/productFlags";
import * as Effect from "effect/Effect";

import { COMPUTER_USE_TOOLS } from "../../../../packages/computer-use-server/src/computerUse/ComputerUseToolDefinitions.ts";
import {
  OPENCODE_T3_TOOL_SEARCH_INSTRUCTIONS,
  openCodePermissionRules,
  openCodeT3McpHeaders,
} from "../../../../packages/provider-opencode/src/server/adapter.ts";
import { ArtifactToolkit } from "../../../../packages/tasks-server/src/artifacts/ArtifactToolDefinitions.ts";
import { BotToolkit } from "../../../../packages/tasks-server/src/bots/BotToolDefinitions.ts";
import { TASK_TOOL_SPECS } from "../../../../packages/tasks-server/src/tools/TaskToolDefinitions.ts";
import { WorkspaceToolkit } from "../linkedProjects/WorkspaceMcpTools.ts";
import * as McpToolExposure from "./McpToolExposure.ts";
import { AttachmentToolkit } from "./toolkits/attachment/tools.ts";
import { DeviceToolkit } from "./toolkits/device/tools.ts";
import { EnvironmentToolkit } from "./toolkits/environment/tools.ts";
import { HtmlToolkit } from "./toolkits/html/tools.ts";
import { IssuesToolkit } from "./toolkits/issues/tools.ts";
import { MessageToolkit } from "./toolkits/message/tools.ts";
import { ProviderToolkit } from "./toolkits/provider/tools.ts";
import { OrchestratorToolkit } from "./toolkits/orchestrator/tools.ts";
import { PreviewToolkit } from "./toolkits/preview/tools.ts";
import { PreviewControlsToolkit } from "./toolkits/previewControls/tools.ts";
import { ProjectToolkit } from "./toolkits/project/tools.ts";
import { ThemeToolkit } from "./toolkits/theme/tools.ts";
import { PullRequestsToolkit } from "./toolkits/pullRequests/tools.ts";
import { ThreadToolkit } from "./toolkits/thread/tools.ts";
import { ToolSearchToolkit } from "./toolkits/toolSearch/tools.ts";
import { WorktreeToolkit } from "./toolkits/worktree/tools.ts";

/** The limit OpenAI-compatible APIs put on one request's tools. */
const API_TOOL_LIMIT = 128;
/** OpenCode 1.19 sends about 15 tools of its own; leave room for more. */
const OPENCODE_OWN_TOOLS_ALLOWANCE = 24;

const listed = (toolkit: {
  readonly tools: Record<
    string,
    { readonly name: string; readonly description?: string | undefined }
  >;
}) =>
  Object.values(toolkit.tools).map((tool) => ({
    name: tool.name,
    description: tool.description ?? "",
  }));

/**
 * Every tool `/mcp` serves in the Up.computer product: McpHttpServer.layer plus
 * its features, where a feature's tool replaces a core tool of the same name.
 */
const upComputerT3Tools = [
  ...new Map(
    [
      ...listed(PreviewToolkit),
      ...listed(OrchestratorToolkit),
      ...listed(ThreadToolkit),
      ...listed(AttachmentToolkit),
      ...listed(ProjectToolkit),
      ...listed(EnvironmentToolkit),
      ...listed(PreviewControlsToolkit),
      ...listed(WorktreeToolkit),
      ...(UPCOMPUTER_PRODUCT_FLAGS.pullRequestAgentTools ? listed(PullRequestsToolkit) : []),
      ...listed(IssuesToolkit),
      ...(UPCOMPUTER_PRODUCT_FLAGS.devices ? listed(DeviceToolkit) : []),
      ...listed(HtmlToolkit),
      ...listed(ThemeToolkit),
      ...listed(MessageToolkit),
      ...listed(ProviderToolkit),
      ...listed(WorkspaceToolkit),
      ...TASK_TOOL_SPECS.map(({ name, description }) => ({ name, description })),
      ...listed(BotToolkit),
      ...listed(ArtifactToolkit),
      ...COMPUTER_USE_TOOLS.map(({ name, description }) => ({ name, description })),
      ...listed(ToolSearchToolkit),
    ].map((tool) => [tool.name, tool] as const),
  ).values(),
];

const SESSION = "opencode-session";

/** What McpHttpServer lists the session in a listing mode, by OpenCode's tool name. */
const sentToModel = (
  exposure: McpToolExposure.McpToolExposure["Service"],
  mode: McpToolExposure.ListingMode = "core",
) =>
  upComputerT3Tools
    .filter((tool) => exposure.isListed(SESSION, tool.name, mode))
    .map((tool) => `t3-code_${tool.name}`);

const exposureFor = () =>
  McpToolExposure.make(
    () => upComputerT3Tools,
    () => Effect.void,
  );

const withinLimit = (sent: ReadonlyArray<string>) =>
  expect(sent.length + OPENCODE_OWN_TOOLS_ALLOWANCE).toBeLessThanOrEqual(API_TOOL_LIMIT);

describe("OpenCode session tools", () => {
  it("ask the T3 MCP server for the core listing and deny none of its tools", () => {
    expect(openCodeT3McpHeaders("Bearer token")).toEqual({
      Authorization: "Bearer token",
      [MCP_TOOL_EXPOSURE_HEADER]: "core",
    });
    const rules = openCodePermissionRules(
      ProviderAdapter.ProviderAdapterRuntimePolicy.make({
        runtimeMode: "full-access",
        interactionMode: "default",
        cwd: null,
      }),
    );
    expect(rules.filter((rule) => rule.permission.startsWith("t3-code"))).toEqual([]);
  });

  it("list the task, bot and thread tools from the first request, as 0.0.39 did", () => {
    const sent = sentToModel(exposureFor());
    for (const tool of [
      "task_create",
      "task_context",
      "task_update",
      "task_get",
      "task_search",
      "task_event_append",
      "agent_create",
      "agent_run_message",
      "bot_create",
      "bot_memory",
      "bot_remember",
      "artifact_create",
      "artifact_get",
      "artifact_update",
      "t3_thread_launch",
      "t3_thread_read",
      "create_threads",
      "delegate_task",
      "orchestrator_capabilities",
      "html_render",
      "link_pull_request",
      "watch_pull_request",
      "send_to_user",
      "request_secret",
      "provider_sign_in",
      "instructions_update",
      "tool_search",
    ]) {
      expect(sent).toContain(`t3-code_${tool}`);
    }
    // Computer use and the browser stay behind tool_search.
    for (const tool of [
      "computer_screenshot",
      "computer_click",
      "preview_open",
      "t3_preview_list",
    ]) {
      expect(sent).not.toContain(`t3-code_${tool}`);
    }
    withinLimit(sent);
  });

  it.effect("stay within the API's 128-tool limit and load computer use and the browser", () =>
    Effect.gen(function* () {
      const exposure = exposureFor();
      // Listing everything would go over the limit.
      expect(upComputerT3Tools.length + OPENCODE_OWN_TOOLS_ALLOWANCE).toBeGreaterThan(
        API_TOOL_LIMIT,
      );

      const computerUse = yield* exposure.search(SESSION, "computer");
      expect(computerUse.tools.map((tool) => tool.name).sort()).toEqual(
        COMPUTER_USE_TOOLS.map((tool) => tool.name).sort(),
      );
      // "use" also matches send_to_user, so the loosest query still finds the screenshot tool.
      expect(
        (yield* exposure.search(SESSION, "computer use")).tools.map((tool) => tool.name),
      ).toContain("computer_screenshot");
      const browser = yield* exposure.search(SESSION, "browser preview");
      expect(browser.tools.map((tool) => tool.name)).toContain("preview_open");
      // The search words OPENCODE_T3_TOOL_SEARCH_INSTRUCTIONS names, one tool each finds.
      for (const [query, tool] of [
        ["preview", "preview_open"],
        ["issue", "create_issue"],
        ["pull_request", "pull_request_create"],
        ["ci", "ci_logs"],
        ["device", "device_open"],
        ["environment", "t3_environment_link"],
        ["theme", "t3_theme_set"],
        ["attachment", "t3_attachment_prepare_upload"],
        ["worktree", "t3_worktree_handoff"],
        ["handoff", "t3_thread_handoff"],
        ["mcp", "t3_mcp_server_update"],
        ["scheduled", "schedule_task"],
        ["force_stop", "t3_thread_force_stop"],
        ["group", "t3_thread_group"],
        ["artifact", "artifact_list"],
        ["instruction_update", "instruction_updates_get"],
        ["instruction_update", "instruction_update_decide"],
        ["workflow_version", "task_workflow_version_set"],
      ] as const) {
        expect(OPENCODE_T3_TOOL_SEARCH_INSTRUCTIONS).toContain(`\`${query}\``);
        expect(
          (yield* exposureFor().search(SESSION, query)).tools.map((found) => found.name),
        ).toContain(tool);
      }

      const sent = sentToModel(exposure);
      for (const tool of ["computer_screenshot", "computer_click", "preview_open", "task_update"]) {
        expect(sent).toContain(`t3-code_${tool}`);
      }
      withinLimit(sent);
    }),
  );

  it.effect("stay within the limit after a long session searched for every tool", () =>
    Effect.gen(function* () {
      const exposure = exposureFor();
      const searchable = upComputerT3Tools.filter(
        (tool) => tool.name !== McpToolExposure.TOOL_SEARCH,
      );
      for (const tool of searchable) yield* exposure.search(SESSION, tool.name);

      for (const mode of ["core", "deferred"] as const) {
        const sent = sentToModel(exposure, mode);
        withinLimit(sent);
        expect(sent).toContain("t3-code_tool_search");
        expect(sent).toContain("t3-code_delegate_task");
        expect(sent).toContain(`t3-code_${searchable.at(-1)?.name}`);
      }
      expect(sentToModel(exposure, "core")).toContain("t3-code_task_create");
    }),
  );

  it("keep the deferred listing Copilot asks for: only the direct tools before a search", () => {
    expect(sentToModel(exposureFor(), "deferred").sort()).toEqual(
      [
        "t3-code_delegate_task",
        "t3-code_orchestrator_capabilities",
        "t3-code_task_status",
        "t3-code_tool_search",
      ].sort(),
    );
  });
});
