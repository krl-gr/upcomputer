import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { describe, expect, it } from "vite-plus/test";

import { groupHubArtifacts, groupHubMembers, memberIdsByEnvironment } from "./groupHubData";
import { newThreadGroup, threadGroupNamed } from "./threadGroupEditMode";
import { threadGroupPickerSections } from "./threadGroupPicker";

const mac = EnvironmentId.make("mac");
const pc = EnvironmentId.make("pc");
const group = (name: string): ThreadGroup => ({ id: name.toLowerCase(), name });
const groups = ["Apps", "Billing", "Core", "Docs", "Édition"].map(group);
const thread = (id: string, name?: string, environmentId = mac) => ({
  id: ThreadId.make(id),
  environmentId,
  ...(name ? { group: group(name) } : {}),
});
const names = (rows: ReadonlyArray<ThreadGroup>) => rows.map(({ name }) => name);

describe("group picker", () => {
  it("lists the current and recent groups first, then the rest by name", () => {
    const sections = threadGroupPickerSections({
      groups,
      threads: [thread("a", "Docs"), thread("b", "Docs")],
      recentGroupIds: ["core", "gone", "docs", "apps"],
      query: "",
    });
    expect(names(sections.recent)).toEqual(["Docs", "Core", "Apps"]);
    expect(names(sections.all)).toEqual(["Billing", "Édition"]);
    expect(sections).toMatchObject({ showsCreate: true, createName: null, canRemove: true });
  });

  it("puts no group first for a mixed selection, which can still leave its groups", () => {
    const sections = threadGroupPickerSections({
      groups,
      threads: [thread("a", "Docs"), thread("b")],
      recentGroupIds: [],
      query: "",
    });
    expect(sections.recent).toEqual([]);
    expect(names(sections.all)).toEqual(names(groups));
    expect(sections.canRemove).toBe(true);
  });

  it("offers to create a typed name unless a group has it, ignoring case", () => {
    const search = (query: string) =>
      threadGroupPickerSections({
        groups,
        threads: [thread("a")],
        recentGroupIds: ["core"],
        query,
      });
    expect(search(" edit ")).toMatchObject({ showsCreate: true, createName: "edit" });
    expect(names(search("edit").all)).toEqual(["Édition"]);
    expect(names(search("CORE").all)).toEqual(["Core"]);
    expect(search("CORE").showsCreate).toBe(false);
    expect(search("core").canRemove).toBe(false);
  });

  it("starts a new group with a monogram in a color no group uses", () => {
    const first = newThreadGroup("1", "Red team", []);
    const second = newThreadGroup("2", "Blue team", [first]);
    expect(first.icon?.kind).toBe("monogram");
    expect(second.icon).not.toMatchObject({ color: (first.icon as { color: string }).color });
    expect(threadGroupNamed(groups, "  docs ")?.id).toBe("docs");
    expect(threadGroupNamed(groups, " ")).toBeUndefined();
  });
});

describe("group page", () => {
  it("lists the unarchived members, the last active first", () => {
    const row = (id: string, updatedAt: string, archivedAt: string | null = null) => ({
      ...thread(id, "Docs"),
      archivedAt,
      settledOverride: null,
      latestUserMessageAt: null,
      updatedAt,
    });
    const members = groupHubMembers(
      [
        row("old", "2026-12-01T00:00:00.000Z"),
        row("gone", "2026-12-03T00:00:00.000Z", "2026-12-04T00:00:00.000Z"),
        row("new", "2026-12-02T00:00:00.000Z"),
      ],
      "docs",
    );
    expect(members.map(({ id }) => id)).toEqual(["new", "old"]);
  });

  it("matches artifacts to members on their own machine only", () => {
    const members = memberIdsByEnvironment([thread("a", "Docs"), thread("b", "Docs", pc)]);
    const artifact = (id: string, environmentId: EnvironmentId, source: string | null) => ({
      id,
      environmentId,
      sourceThreadId: source === null ? null : ThreadId.make(source),
    });
    expect(
      groupHubArtifacts(
        [
          artifact("1", mac, "a"),
          artifact("2", pc, "a"),
          artifact("3", pc, "b"),
          artifact("4", mac, null),
        ],
        members,
      ).map(({ id }) => id),
    ).toEqual(["1", "3"]);
  });
});
