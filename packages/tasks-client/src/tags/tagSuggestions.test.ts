import * as NodeAssert from "node:assert/strict";
import { test } from "vite-plus/test";

import { tagFilterOptions, tagLabel, tagSuggestions, typedTag } from "./tagSuggestions.ts";

const agents = [
  {
    id: "dev",
    name: "Developer",
    enabled: true,
    projectId: "project-1",
    startTags: ["dev", "release"],
  },
  { id: "rev", name: "Reviewer", enabled: true, projectId: null, startTags: ["review", "release"] },
  { id: "paused", name: "Paused", enabled: false, projectId: "project-1", startTags: ["paused"] },
  {
    id: "archived",
    name: "Archived",
    enabled: true,
    archivedAt: "2026-10-19T09:00:00.000Z",
    projectId: "project-1",
    startTags: ["archived"],
  },
  { id: "else", name: "Elsewhere", enabled: true, projectId: "project-2", startTags: ["other"] },
];

const suggest = (query: string, taskTags: readonly string[] = []) =>
  tagSuggestions({
    query,
    taskTags,
    projectId: "project-1",
    agents,
    knownTags: ["bug", "dev", "ui"],
  }).map(({ tag, agents }) => (agents.length > 0 ? `${tag} (${agents.join(", ")})` : tag));

test("offers the project's agents' trigger tags with their names, then tags in use", () => {
  NodeAssert.deepEqual(suggest(""), [
    "dev (Developer)",
    "release (Developer, Reviewer)",
    "review (Reviewer)",
    "bug",
    "ui",
  ]);
});

test("leaves out the task's tags and matches a tag or an agent's name", () => {
  NodeAssert.deepEqual(suggest("", ["dev", "bug"]), [
    "release (Developer, Reviewer)",
    "review (Reviewer)",
    "ui",
  ]);
  NodeAssert.deepEqual(suggest("review"), ["release (Developer, Reviewer)", "review (Reviewer)"]);
  NodeAssert.deepEqual(suggest("U"), ["bug", "ui"]);
});

test("a bot's own tag goes by the bot's name, and an unusable bot is not offered", () => {
  const bot = {
    id: "bot:1",
    name: "Assistant",
    enabled: true,
    projectId: null,
    startTags: ["bot:bot:1"],
  };
  const offered = tagSuggestions({
    query: "assis",
    taskTags: [],
    projectId: null,
    agents: [bot],
    knownTags: ["bot:bot:1", "bot:bot:gone"],
  });
  NodeAssert.deepEqual(offered, [{ tag: "bot:bot:1", label: "Assistant", agents: [] }]);
  NodeAssert.equal(typedTag("Assistant", offered), "bot:bot:1", "typing the name picks the bot");
  NodeAssert.equal(typedTag("Assist", offered), "Assist");
  NodeAssert.deepEqual(
    ["bot:bot:1", "bot:bot:gone", "ui"].map((tag) => tagLabel(tag, [bot], "Bot")),
    ["Assistant", "Bot", "ui"],
  );
});

test("the filter also offers tags that only start an agent, and chosen ones", () => {
  NodeAssert.deepEqual(
    tagFilterOptions({ taskTags: ["web", "", "dev"], agents, chosen: ["ops"] }),
    ["dev", "ops", "other", "release", "review", "web"],
  );
});
