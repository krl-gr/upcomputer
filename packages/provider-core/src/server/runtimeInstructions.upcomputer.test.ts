import { assert, describe, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts/baseSchemas";

import { stripT3PromptInstructions } from "./orchestrationInstructions.ts";
import { setPullRequestAgentToolsRegistered } from "./pullRequestAgentTools.ts";
import { buildRuntimeInstructions } from "./runtimeInstructions.ts";
import {
  setProjectUserInstructions,
  setUserInstructions,
  USER_INSTRUCTIONS_HEADING,
} from "./userInstructions.ts";

describe("buildRuntimeInstructions and the pull request agent tools", () => {
  it("tells agents to link and watch PRs only while the server registers the tools", () => {
    assert.include(buildRuntimeInstructions({ harness: "Codex" }), "<pull_request_linking>");

    setPullRequestAgentToolsRegistered(false);
    try {
      const instructions = buildRuntimeInstructions({ harness: "Codex" });
      assert.notInclude(instructions, "<pull_request_linking>");
      assert.include(instructions, "through the Codex harness");
    } finally {
      setPullRequestAgentToolsRegistered(true);
    }
  });
});

describe("buildRuntimeInstructions and All chats instructions", () => {
  const projectId = ProjectId.make("project-a");
  const inProject = (id: ProjectId, cwd: string) =>
    buildRuntimeInstructions({ harness: "Codex", runtimePolicy: { cwd, projectId: id } });

  it("adds the project's text after the global one, in the project root and in a worktree", () => {
    const heading = `# ${USER_INSTRUCTIONS_HEADING}\n\n`;
    setUserInstructions("Be brief.");
    setProjectUserInstructions(projectId, "Use pnpm.\n");
    try {
      const both = `${heading}Be brief.\n\nFor this project:\n\nUse pnpm.`;
      assert.isTrue(inProject(projectId, "/work/app").endsWith(both));
      assert.isTrue(inProject(projectId, "/worktrees/feature").endsWith(both));
      assert.isTrue(
        inProject(ProjectId.make("project-b"), "/work/app").endsWith(`${heading}Be brief.`),
      );

      // With no global text, the block a provider echoes is still recognized and stripped.
      setUserInstructions("");
      const projectOnly = inProject(projectId, "/work/app");
      assert.isTrue(projectOnly.endsWith(`${heading}For this project:\n\nUse pnpm.`));
      assert.equal(stripT3PromptInstructions(`Hello\n\n${projectOnly}`).trim(), "Hello");

      setProjectUserInstructions(projectId, " ");
      assert.notInclude(inProject(projectId, "/work/app"), heading);
    } finally {
      setUserInstructions("");
      setProjectUserInstructions(projectId, "");
    }
  });
});
