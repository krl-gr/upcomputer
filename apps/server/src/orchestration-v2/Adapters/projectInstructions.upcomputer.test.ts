import { assert, describe, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  setProjectUserInstructions,
  setUserInstructions,
  USER_INSTRUCTIONS_HEADING,
} from "@t3tools/provider-core/server/userInstructions";
import * as Effect from "effect/Effect";

import * as ClaudeAdapter from "./ClaudeAdapter.ts";
import * as CodexAdapter from "./CodexAdapter.ts";

const projectId = ProjectId.make("project-instructions");
const other = ProjectId.make("project-other");
const HEADING = `# ${USER_INSTRUCTIONS_HEADING}`;

const withInstructions = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.sync(() => {
    setUserInstructions("Be brief.");
    setProjectUserInstructions(projectId, "Use pnpm.");
    setProjectUserInstructions(other, "Use cargo.");
  }).pipe(
    Effect.andThen(effect),
    Effect.ensuring(
      Effect.sync(() => {
        setUserInstructions("");
        setProjectUserInstructions(projectId, "");
        setProjectUserInstructions(other, "");
      }),
    ),
  );

// Both run in a worktree, whose path does not lead to the project.
describe("a project's All chats instructions in provider sessions", () => {
  it.effect("Claude gets them after the global text, in one system prompt block", () =>
    withInstructions(
      Effect.sync(() => {
        const append = (project?: ProjectId) =>
          (
            ClaudeAdapter.makeClaudeQueryOptions({
              modelSelection: {
                instanceId: ProviderInstanceId.make("claudeAgent"),
                model: "claude-sonnet-4-6",
              },
              nativeThreadId: "project-instructions",
              resume: false,
              cwd: "/worktrees/feature",
              ...(project === undefined ? {} : { projectId: project }),
            }).systemPrompt as { readonly append: string }
          ).append;
        const text = append(projectId);
        assert.include(text, `${HEADING}\n\nBe brief.\n\nFor this project:\n\nUse pnpm.`);
        assert.lengthOf(text.split(HEADING), 2);
        assert.notInclude(text, "Use cargo.");
        assert.notInclude(append(), "For this project:");
      }),
    ),
  );

  it.effect("Codex gets them in their own context entry, apart from the global text's cap", () =>
    withInstructions(
      Effect.gen(function* () {
        const { additionalContext } = yield* CodexAdapter.buildCodexTurnStartParams({
          nativeThreadId: "project-instructions",
          codexInput: [{ type: "text", text: "test" }],
          runtimePolicy: {
            runtimeMode: "full-access",
            interactionMode: "default",
            cwd: "/worktrees/feature",
            projectId,
          },
          modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
          hasT3Mcp: true,
        });
        assert.equal(additionalContext?.["user_instructions"]?.value, `${HEADING}\n\nBe brief.`);
        assert.equal(
          additionalContext?.["user_instructions_project"]?.value,
          `${HEADING}\n\nFor this project:\n\nUse pnpm.`,
        );
        assert.notInclude(additionalContext?.["t3_code_runtime"]?.value ?? "", HEADING);
      }),
    ),
  );
});
