import { describe, expect, it } from "@effect/vitest";
import { mcpToolPresentation } from "./mcpToolPresentation.ts";

describe("mcpToolPresentation", () => {
  it.each(["javascript:alert(1)"])("ignores an invalid logo %s", (iconUrl) => {
    expect(
      mcpToolPresentation({
        serverName: "weather",
        toolName: "get_weather",
        iconUrl,
        title: "x".repeat(161),
      }),
    ).toEqual({
      title: "get weather",
      toolSource: { key: "mcp:weather", name: "weather", kind: "integration" },
    });
  });

  // The app's own server is never shown as an integration; upstream replaced our
  // "Used Up.computer integration" label, so only the tool's title remains.
  it.each(["t3-code", "t3_code_direct"])(
    "never shows the app's own %s server as an integration",
    (serverName) => {
      expect(mcpToolPresentation({ serverName, toolName: "task_update" })).toEqual({
        title: "task update",
      });
    },
  );
});
