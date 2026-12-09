import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";

import { GitCommandError } from "./git.ts";

const decodeGitCommandError = Schema.decodeUnknownSync(Schema.toCodecJson(GitCommandError));
const failure = (operation: string, detail: string) =>
  decodeGitCommandError({
    _tag: "GitCommandError",
    operation,
    command: "git",
    cwd: "/repo",
    detail,
  });

describe("GitCommandError message", () => {
  it("says what Git could not do in plain words", () => {
    expect(failure("GitVcsDriver.createWorktree", "git worktree add failed").message).toBe(
      "Git couldn't create the worktree: git worktree add failed.",
    );
    expect(
      failure("GitVcsDriver.createWorktree.updateSubmodules", "git command failed").message,
    ).toBe(
      "Git couldn't check out the submodules. Try again, and check the Git output in a terminal if it keeps failing.",
    );
  });
});
