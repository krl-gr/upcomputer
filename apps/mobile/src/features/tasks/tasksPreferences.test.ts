import { describe, expect, it, vi } from "vite-plus/test";

const phone = vi.hoisted(() => ({ stored: null as string | null }));
vi.mock("expo-secure-store", () => ({
  getItem: () => phone.stored,
  setItemAsync: async (_key: string, value: string) => {
    phone.stored = value;
  },
}));

import { DEFAULT_WORKER_TASK_FILTERS } from "./taskListState";
import {
  chooseTasksView,
  chooseWorkerFilters,
  DEFAULT_TASKS_PREFERENCES,
  decodeTasksPreferences,
  resetWorkerFilters,
  toggleFilterSection,
} from "./tasksPreferences";

/** What the app would start with now: every change is stored at once. */
const afterRestart = () => decodeTasksPreferences(phone.stored);

describe("tasks tab preferences", () => {
  it("starts on Tasks with two days in the week", () => {
    expect(decodeTasksPreferences(null)).toEqual(DEFAULT_TASKS_PREFERENCES);
    expect(DEFAULT_TASKS_PREFERENCES.view).toBe("workers");
    expect(DEFAULT_TASKS_PREFERENCES.daysShown).toBe(2);
  });

  it("keeps each readable field and defaults the rest, so one bad value resets nothing else", () => {
    const stored = decodeTasksPreferences(
      JSON.stringify({
        view: "automations",
        daysShown: 5,
        plannerKind: "routine",
        weekStacked: "full",
        workerFilters: { status: "Done" },
        unknown: 1,
      }),
    );
    expect(stored).toEqual({
      ...DEFAULT_TASKS_PREFERENCES,
      view: "automations",
      plannerKind: "routine",
      weekStacked: "full",
    });
    expect(decodeTasksPreferences("not json")).toEqual(DEFAULT_TASKS_PREFERENCES);
  });
});

describe("the filters screen", () => {
  it("keeps each section as it was left, starting with only Project open", () => {
    expect(afterRestart().openFilterSections).toEqual(["project"]);
    toggleFilterSection("tags");
    toggleFilterSection("project");
    expect(afterRestart().openFilterSections).toEqual(["tags"]);
  });

  it("applies each choice at once on top of the others, and Reset clears them all", () => {
    chooseWorkerFilters({ projectId: "shop" });
    chooseWorkerFilters({ status: "In Progress" });
    chooseWorkerFilters({ tags: ["docs"], archive: "all", lastRun: "failed" });
    expect(afterRestart().workerFilters).toEqual({
      projectId: "shop",
      status: "In Progress",
      lastRun: "failed",
      tags: ["docs"],
      archive: "all",
    });
    const { openFilterSections } = afterRestart();
    resetWorkerFilters();
    expect(afterRestart()).toMatchObject({
      workerFilters: DEFAULT_WORKER_TASK_FILTERS,
      openFilterSections,
    });
  });

  it("closes only for the other list", () => {
    const close = vi.fn();
    chooseTasksView("workers", close);
    expect(close).not.toHaveBeenCalled();
    chooseTasksView("automations", close);
    expect(close).toHaveBeenCalledOnce();
    expect(afterRestart().view).toBe("automations");
  });
});
