import { ArtifactConflict, TaskError } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

export type ToolFailureCode =
  | "not_found"
  | "project_unclear"
  | "model_unclear"
  | "busy"
  | "plan_mode"
  | "not_a_bot_chat"
  | "version_conflict"
  | "invalid_input"
  /** The tool explained why it would not do it. */
  | "refused"
  /** Reading or saving failed. */
  | "failed";

const isTaskError = Schema.is(TaskError);
const isConflict = Schema.is(ArtifactConflict);

const SENTENCES: ReadonlyArray<readonly [RegExp, ToolFailureCode]> = [
  [/plan mode/, "plan_mode"],
  [/doesn?'?t? ?(not )?belong to a bot|calling thread/, "not_a_bot_chat"],
  [/Couldn't tell which project/, "project_unclear"],
  [/model (decision|selection)/, "model_unclear"],
  [/is being worked on|already ended|already exists|changed after/, "busy"],
  [/not found|no longer exists/, "not_found"],
  [/is invalid|^Pass |more than once|takes 1 to|must (be|have)|is required/, "invalid_input"],
];

/** Reads one of the tools' own sentences. The sentence can hold a name, so only the code leaves. */
export const refusalCode = (text: string): ToolFailureCode =>
  SENTENCES.find(([sentence]) => sentence.test(text))?.[1] ?? "refused";

export function toolFailureCode(cause: unknown): ToolFailureCode {
  if (isConflict(cause)) return "version_conflict";
  if (Schema.isSchemaError(cause)) return "invalid_input";
  return isTaskError(cause) ? refusalCode(cause.message) : "failed";
}
