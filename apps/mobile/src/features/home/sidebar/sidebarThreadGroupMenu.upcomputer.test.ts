import type { ThreadGroupDestination } from "@t3tools/client-runtime/state/thread-groups";
import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import {
  newThreadDestination,
  sidebarThreadGroupMenuActions,
  type SidebarThreadGroupMenuInput,
} from "./sidebarThreadGroupMenu";
import { sidebarThreadMenuActions, type SidebarThreadMenuInput } from "./sidebarThreadMenu";

const destination = (project: string, environmentLabel: string | null): ThreadGroupDestination => ({
  projectRef: { environmentId: EnvironmentId.make("mac"), projectId: ProjectId.make(project) },
  projectLabel: project,
  environmentLabel,
});
const groupInput: SidebarThreadGroupMenuInput = {
  destinations: [destination("app", null)],
  pinned: false,
  canPin: true,
  snooze: [{ id: "snooze:custom", title: "Custom…" }],
  canSnooze: true,
  settled: null,
  canSettle: false,
  canEdit: true,
};
const titles = (input: Partial<SidebarThreadGroupMenuInput>) =>
  sidebarThreadGroupMenuActions({ ...groupInput, ...input }).map(({ title }) => title);

describe("group heading menu", () => {
  it("archives where threads do not settle, and settles where they do", () => {
    expect(titles({})).toEqual([
      "Open group",
      "New thread in group",
      "Pin group",
      "Snooze group",
      "Archive group",
      "Edit group",
      "Ungroup threads",
    ]);
    expect(titles({ settled: true, pinned: null, snooze: "wake" })).toEqual([
      "Open group",
      "New thread in group",
      "Wake group",
      "Reopen group",
      "Edit group",
      "Ungroup threads",
    ]);
  });

  it("asks where to start a thread only when there is a choice", () => {
    const newThread = (destinations: ThreadGroupDestination[]) =>
      sidebarThreadGroupMenuActions({ ...groupInput, destinations })[1]!;
    expect(newThread([]).attributes?.disabled).toBe(true);
    expect(newThread(groupInput.destinations.slice()).subactions).toBeUndefined();

    const both = [destination("app", "Mac"), destination("site", "PC")];
    const subactions = newThread(both).subactions!;
    expect(subactions.map(({ title, subtitle }) => [title, subtitle])).toEqual([
      ["app", "Mac"],
      ["site", "PC"],
    ]);
    expect(newThreadDestination(subactions[1]!.id!, both)).toBe(both[1]);
    expect(newThreadDestination("new-thread", both)).toBe(both[0]);
    expect(newThreadDestination("edit", both)).toBeUndefined();
  });

  it("disables what the connection may not do, down to the snooze choices", () => {
    const actions = sidebarThreadGroupMenuActions({
      ...groupInput,
      canEdit: false,
      canPin: false,
      canSnooze: false,
    });
    expect(actions.filter(({ attributes }) => attributes?.disabled).map(({ id }) => id)).toEqual([
      "pin",
      "snooze",
      "archive",
      "edit",
      "ungroup",
    ]);
    expect(actions.find(({ id }) => id === "snooze")!.subactions![0]!.attributes?.disabled).toBe(
      true,
    );
  });
});

describe("thread menu", () => {
  const threadInput: SidebarThreadMenuInput = {
    branch: null,
    pinned: false,
    snooze: null,
    regenerateTitle: null,
    shareWithGuest: false,
    filter: null,
    turnIntoProject: null,
    turnIntoBot: false,
    path: false,
    archivable: true,
  };
  it("offers groups in its first section, and not where groups are off", () => {
    const top = (group: SidebarThreadMenuInput["group"]) =>
      sidebarThreadMenuActions({ ...threadInput, ...(group ? { group } : {}) })[0]!.subactions!.map(
        ({ title }) => title,
      );
    expect(top("move")).toEqual(["Pin thread", "Move to group…"]);
    expect(top("add")).toEqual(["Pin thread", "Add to group…"]);
    expect(top(null)).toEqual(["Pin thread"]);
  });
});
