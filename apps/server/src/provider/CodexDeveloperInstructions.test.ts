import * as NodeAssert from "node:assert/strict";
import { describe, it } from "vite-plus/test";

import {
  buildCodexAdditionalContext,
  CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES,
  CODEX_T3_MCP_SERVER,
} from "./CodexDeveloperInstructions.ts";

describe("buildCodexAdditionalContext", () => {
  it("keeps every entry within Codex's per-entry cap with browser and device tools", () => {
    const context = buildCodexAdditionalContext(
      { model: "custom-model", modelName: "Custom 🦊 Model", reasoningEffort: "xhigh" },
      { browser: true, device: true },
    );

    for (const [key, entry] of Object.entries(context)) {
      // Codex counts ceil(UTF-8 bytes / 4) tokens, excluding keys and wrappers.
      const bytes = Buffer.byteLength(entry.value, "utf8");
      const limit = CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES;
      NodeAssert.ok(
        bytes <= limit,
        `${key}: ${bytes} UTF-8 bytes exceeds Codex's ${limit}-byte per-entry cap by ${bytes - limit} bytes; split the instructions into separate entries to avoid silent truncation`,
      );
    }
  });
});

describe("Codex tool call hints", () => {
  const runtime = { model: "gpt-5.3-codex", reasoningEffort: "high" };

  it("names hinted tools as code mode exposes the t3-code server's tools", () => {
    // Codex replaces the server name's `-` with `_` (checked against Codex 0.162 rollouts).
    NodeAssert.equal(CODEX_T3_MCP_SERVER, "t3-code");
    const context = buildCodexAdditionalContext(runtime, {
      browser: false,
      device: false,
      toolCallHints: [
        { name: "task_get", args: "{id}" },
        { name: "task_search", args: "{status?}" },
      ],
    });
    NodeAssert.equal(
      context.t3_code_tool_calls?.value,
      "In Codex code mode, call these Up.computer tools in exec directly, without an ALL_TOOLS lookup: `tools.mcp__t3_code__task_get({id})`, `tools.mcp__t3_code__task_search({status?})`.",
    );
  });

  it("adds nothing without hints", () => {
    NodeAssert.equal(
      buildCodexAdditionalContext(runtime, { browser: true, device: false, toolCallHints: [] })
        .t3_code_tool_calls,
      undefined,
    );
    NodeAssert.equal(buildCodexAdditionalContext(runtime, true).t3_code_tool_calls, undefined);
  });
});
