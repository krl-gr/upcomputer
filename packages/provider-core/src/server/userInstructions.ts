/**
 * The user's "all chats" instructions (the top-level `customInstructions`
 * setting), as one delimited block every provider session gets in its most
 * system-level channel. Adapters read it through `buildRuntimeInstructions`
 * (Codex through its own additional-context entry, Pi through its extension),
 * so a change applies to the next session or turn that builds its
 * instructions. The server keeps the value in sync with its settings
 * (`apps/server/src/provider/UserInstructions.ts`).
 *
 * A project can add its own text after the global one. The Tasks server stores
 * those and hands them over; adapters name the project by the thread's project
 * id, never by cwd, since a thread in a worktree runs outside the project root.
 */
export const USER_INSTRUCTIONS_HEADING = "User instructions (from Up.computer settings)";

let current = "";
const projectAdditions = new Map<string, string>();

/**
 * Returns `undefined` when there is nothing to add.
 *
 * @public Up.computer pro's Pi adapter test builds its expected block with it.
 */
export function formatUserInstructionsBlock(instructions: string): string | undefined {
  const trimmed = instructions.trim();
  return trimmed ? `# ${USER_INSTRUCTIONS_HEADING}\n\n${trimmed}` : undefined;
}

const projectText = (projectId: string | undefined): string => {
  const text = projectId === undefined ? undefined : projectAdditions.get(projectId)?.trim();
  return text ? `For this project:\n\n${text}` : "";
};

/** The global text and the project's addition, or `undefined` when both are empty. */
export function currentUserInstructionsBlock(projectId?: string): string | undefined {
  return formatUserInstructionsBlock(
    [current.trim(), projectText(projectId)].filter(Boolean).join("\n\n"),
  );
}

/** The project's addition alone, for harnesses that cap the size of each entry. */
export function currentProjectInstructionsBlock(projectId: string | undefined): string | undefined {
  return formatUserInstructionsBlock(projectText(projectId));
}

/** Set by the server from its settings; tests set it directly. */
export function setUserInstructions(instructions: string): void {
  current = instructions;
}

/** Set by the Tasks server from its storage; an empty text clears the project's addition. */
export function setProjectUserInstructions(projectId: string, instructions: string): void {
  if (instructions.trim()) projectAdditions.set(projectId, instructions);
  else projectAdditions.delete(projectId);
}
