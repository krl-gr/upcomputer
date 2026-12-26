import type { ClaudeSettings } from "@t3tools/contracts/settings";

/**
 * Claude Code's own artifact tool publishes pages to claude.ai. Agents mix it up with Up.computer's
 * Artifacts, and it adds about 43,000 characters to the first request, so it is off unless the
 * instance's "Publish to claude.ai" switch is on. This documented variable removes the tools, the
 * `claude-artifacts` server with its instructions, and the skills and commands that need them.
 */
export const claudeArtifactToolEnvironment = (
  config: Partial<Pick<ClaudeSettings, "publishToClaudeAi">>,
): NodeJS.ProcessEnv =>
  config.publishToClaudeAi === true ? {} : { CLAUDE_CODE_DISABLE_ARTIFACT: "1" };
