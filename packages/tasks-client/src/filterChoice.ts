import { TASK_TAG_NONE, TaskListChoice, type TaskPageInput } from "@t3tools/tasks-contracts/v1";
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
 * The Tags filter as a task query takes it: a task passes with any tag the choice shows. A lone
 * picked tag goes as the single-value filter, which older servers know too.
 */
export function tagSearch(tags: FilterChoice): Pick<TaskPageInput, "tags" | "tagChoice"> {
  if (isAllChoice(tags) || isNoChoice(tags)) return {};
  return tags.mode === "only" && tags.values.length === 1 && tags.values[0] !== TASK_TAG_NONE
    ? { tags: tags.values }
    : { tagChoice: tags };
}

/** Whether a loaded task passes the Tags filter, which an older server ignores. */
export function choiceShowsTags(choice: FilterChoice, tags: readonly string[]): boolean {
  return (tags.length === 0 ? [TASK_TAG_NONE] : tags).some((tag) => choiceShows(choice, tag));
}

/**
 * One option switched on or off, and no other. Every option on is All again, so it also covers
 * values that turn up later.
 */
export function toggledChoice(
  choice: FilterChoice,
  value: string,
  options: readonly string[],
): FilterChoice {
  const next: FilterChoice = {
    mode: choice.mode,
    values: choice.values.includes(value)
      ? choice.values.filter((candidate) => candidate !== value)
      : [...choice.values, value],
  };
  const shown = options.filter((option) => choiceShows(next, option)).length;
  if (shown === 0) return NO_CHOICE;
  return shown === options.length ? ALL_CHOICE : next;
}
