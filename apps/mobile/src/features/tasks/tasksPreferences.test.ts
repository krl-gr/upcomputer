import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("expo-secure-store", () => ({}));

import { DEFAULT_TASKS_PREFERENCES, decodeTasksPreferences } from "./tasksPreferences";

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
