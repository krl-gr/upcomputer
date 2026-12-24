/**
 * Design draft: where the project filter sits. `chips`: a row of projects under the title. `title`:
 * the project under the title, which opens the projects. `bar`: a row with a menu per filter.
 */
export type TaskFilterDraft = "chips" | "title" | "bar";
export const TASK_FILTER_DRAFT = "chips" as TaskFilterDraft;

/** `chips` only: every chip with its name, or the badge alone until it is chosen. */
export const TASK_CHIP_LABELS = "badges" as "names" | "badges";
