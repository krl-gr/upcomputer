import { createTabTitles } from "./tabTitles.ts";

/** The right-panel tab family of a task's own tab; its surfaces are `tasks.task:<taskKey>`. */
export const TASK_TAB_FAMILY = "tasks.task";

/** The title each task's side-panel tab shows, by task key. */
export const taskTabTitles = createTabTitles("upcomputer:task-tab-titles:v1");
