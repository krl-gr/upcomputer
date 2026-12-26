import { TaskListChoice } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

/** "No restriction" value of the single-choice filters saved before several values could be on. */
export const ALL_FILTER = "__all__";

/** What a list filter shows, as the server's queries take it. */
export type FilterChoice = TaskListChoice;

/** Everything except nothing: the filter is off. */
export const ALL_CHOICE: FilterChoice = { mode: "except", values: [] };

/** Only nothing: every option is off, to pick from scratch. No task passes. */
export const NO_CHOICE: FilterChoice = { mode: "only", values: [] };

export function onlyChoice(values: readonly string[]): FilterChoice {
  return values.length === 0 ? ALL_CHOICE : { mode: "only", values };
}

const StoredChoice = Schema.Union([
  TaskListChoice,
  Schema.Array(Schema.String),
  Schema.NullOr(Schema.String),
]);

/** Reads a stored choice, also one saved as a single value (or null for All) or as a list. */
export const FilterChoice = StoredChoice.pipe(
  Schema.decodeTo(
    Schema.toType(TaskListChoice),
    SchemaTransformation.transform<FilterChoice, typeof StoredChoice.Type>({
      decode: (stored) => {
        if (stored === null || stored === ALL_FILTER) return ALL_CHOICE;
        if (typeof stored === "string") return onlyChoice([stored]);
        return "mode" in stored ? stored : onlyChoice(stored);
      },
      encode: (choice) => choice,
    }),
  ),
);

export function isAllChoice(choice: FilterChoice): boolean {
  return choice.mode === "except" && choice.values.length === 0;
}

export function isNoChoice(choice: FilterChoice): boolean {
  return choice.mode === "only" && choice.values.length === 0;
}

export function choiceShows(choice: FilterChoice, value: string): boolean {
  return choice.values.includes(value) === (choice.mode === "only");
}

/**
 * One option switched on or off, and no other. Every option on is All again, so it also covers
 * values that turn up later. With `keepOnly`, for values a task can lack or that may not all be
 * offered (tags), options picked one by one stay a pick: All would add the tasks without them.
 */
export function toggledChoice(
  choice: FilterChoice,
  value: string,
  options: readonly string[],
  keepOnly = false,
): FilterChoice {
  const next: FilterChoice = {
    mode: choice.mode,
    values: choice.values.includes(value)
      ? choice.values.filter((candidate) => candidate !== value)
      : [...choice.values, value],
  };
  const shown = options.filter((option) => choiceShows(next, option)).length;
  if (shown === 0) return NO_CHOICE;
  return shown === options.length && !(keepOnly && next.mode === "only") ? ALL_CHOICE : next;
}
