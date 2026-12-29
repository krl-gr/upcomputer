import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { ProjectIconColor } from "@t3tools/contracts/project";
import { describe, expect, it } from "vite-plus/test";
import {
  createThreadGroupDestinationsCache,
  currentThreadGroup,
  orderedPickerThreadGroups,
  pickDefaultGroupIcon,
  threadGroupDestinations,
} from "./threadGroups.ts";

const local = EnvironmentId.make("local");
const remote = EnvironmentId.make("remote");
const web = { environmentId: local, projectId: ProjectId.make("web") };
const mobile = { environmentId: local, projectId: ProjectId.make("mobile") };
const remoteWeb = { ...web, environmentId: remote };
const labels = {
  projectLabel: (ref: typeof web) => ref.projectId.toUpperCase(),
  environmentLabel: (id: EnvironmentId) => id.toUpperCase(),
};

describe("thread group destinations", () => {
  it("keeps member order and labels machines only across eligible destinations", () => {
    const members = [mobile, web, mobile, remoteWeb];
    expect(threadGroupDestinations({ members, ...labels })).toEqual([
      { projectRef: mobile, projectLabel: "MOBILE", environmentLabel: "LOCAL" },
      { projectRef: web, projectLabel: "WEB", environmentLabel: "LOCAL" },
      { projectRef: remoteWeb, projectLabel: "WEB", environmentLabel: "REMOTE" },
    ]);
    expect(
      threadGroupDestinations({
        members,
        ...labels,
        projectLabel: (ref) => (ref.environmentId === remote ? null : labels.projectLabel(ref)),
      }),
    ).toEqual([
      { projectRef: mobile, projectLabel: "MOBILE", environmentLabel: null },
      { projectRef: web, projectLabel: "WEB", environmentLabel: null },
    ]);
  });

  it("reuses unchanged choices and refreshes names, order and availability", () => {
    const read = createThreadGroupDestinationsCache();
    const input = { members: [web, remoteWeb], ...labels };
    const before = read(input);
    expect(read({ ...input, members: [{ ...web }, web, remoteWeb] })).toBe(before);
    expect(read({ ...input, environmentLabel: () => "Laptop" })[1]?.environmentLabel).toBe(
      "Laptop",
    );
    expect(read({ ...input, members: [remoteWeb, web] })[0]?.projectRef).toEqual(remoteWeb);
    expect(read({ ...input, projectLabel: () => "Renamed" })[0]?.projectLabel).toBe("Renamed");
    expect(read({ ...input, projectLabel: () => null })).toEqual([]);
  });
});

describe("thread group picker", () => {
  it("finds a live settled group with its icon and drops a group with only archived members", () => {
    const group = { id: "g", name: "Build" };
    const live = { ...group, icon: { kind: "emoji", emoji: "🔧" } as const };
    const member = { group, archivedAt: null, settledOverride: "settled" } as const;
    const archived = { ...member, group: { ...live, name: "Old" }, archivedAt: "yesterday" };
    expect(currentThreadGroup([archived, member, { ...member, group: live }], "g")).toEqual(live);
    expect(currentThreadGroup([archived], "g")).toBeNull();
  });

  it("uses the first unused icon color and falls back to blue when all are in use", () => {
    const groups = ProjectIconColor.literals.map((color) => ({
      id: color,
      name: color,
      icon: { kind: "lucide", name: "star", color } as const,
    }));
    expect(
      pickDefaultGroupIcon("Release Tools", [
        ...groups.filter(({ id }) => id !== "red" && id !== "orange"),
        { id: "other", name: "Other", icon: { kind: "monogram", text: "O", color: "red" } },
      ]),
    ).toEqual({ kind: "monogram", text: "RT", color: "orange" });
    expect(pickDefaultGroupIcon("東京", groups)).toEqual({
      kind: "monogram",
      text: "東",
      color: "blue",
    });
  });

  it("puts the current group before three distinct live recents and sorts the rest by name", () => {
    const groups = ["Zulu", "Beta", "Echo", "Delta", "Alpha", "Gamma"].map((name, index) => ({
      id: String(index),
      name,
    }));
    expect(
      orderedPickerThreadGroups(groups, "3", ["missing", "2", "3", "2", "5", "1", "0"]).map(
        (group) => group.name,
      ),
    ).toEqual(["Delta", "Echo", "Gamma", "Beta", "Alpha", "Zulu"]);
    expect(orderedPickerThreadGroups(groups, null, []).map((group) => group.name)).toEqual([
      "Alpha",
      "Beta",
      "Delta",
      "Echo",
      "Gamma",
      "Zulu",
    ]);
  });
});
