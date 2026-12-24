import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import { createShownVersions } from "@t3tools/tasks-client/artifacts/artifactKeys";
import {
  ArtifactFilters,
  type ArtifactListView,
  matchingArtifacts,
  type ScopedArtifact,
} from "@t3tools/tasks-client/artifacts/artifactLists";
import { ArtifactId } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";
import { describe, expect, it, vi } from "vite-plus/test";

import type { AppBarMenuItem } from "../../components/ui/AppBar.types";
import { artifactListMenu } from "./artifactListMenu";
import { artifactNote } from "./artifactNote";
import { artifactHostScript, readHostMessage } from "./artifactPageHost";
import { artifactViewerState } from "./viewerState";

const decodeContext = Schema.decodeUnknownSync(OrchestrationMessageContext);
const decodeFilters = Schema.decodeSync(ArtifactFilters);

const SECRET = "secret-1";
const posted = (message: unknown, envelope: object = {}) =>
  JSON.stringify({ secret: SECRET, active: false, message, ...envelope });

describe("what an artifact's page may ask of the app", () => {
  it("takes messages only from the host script, and a link only from a tap", () => {
    const save = { upArtifact: "state", patch: { done: true } };
    const link = { upArtifact: "link", href: "https://example.com" };
    expect(readHostMessage(posted(save), SECRET)).toEqual({
      type: "state",
      patch: { done: true },
    });
    // On Android a page can post to the app by itself, without the secret it cannot read.
    expect(readHostMessage(JSON.stringify(save), SECRET)).toBeNull();
    expect(readHostMessage(posted(save, { secret: "guess" }), SECRET)).toBeNull();
    expect(readHostMessage("not json", SECRET)).toBeNull();
    expect(readHostMessage(posted(link), SECRET)).toBeNull();
    expect(readHostMessage(posted(link, { active: true }), SECRET)).toEqual({
      type: "link",
      href: "https://example.com",
    });
  });

  it("relays the page's own frame and nothing else to the app", () => {
    const page = { postMessage: vi.fn() };
    const app = { postMessage: vi.fn() };
    const window: Record<string, unknown> = { ReactNativeWebView: app };
    let listener: (event: { source: unknown; data: unknown }) => void = () => {};
    new Function("window", "frames", "addEventListener", "navigator", artifactHostScript(SECRET))(
      window,
      [page],
      (_type: string, next: typeof listener) => (listener = next),
      { userActivation: { isActive: true } },
    );
    listener({ source: {}, data: { upArtifact: "ready" } });
    expect(app.postMessage).not.toHaveBeenCalled();
    listener({ source: page, data: { upArtifact: "ready" } });
    expect(readHostMessage(app.postMessage.mock.calls[0]![0], SECRET)).toEqual({ type: "ready" });
    (window.__artifactSend as (message: unknown) => void)({ upArtifact: "annotate", on: true });
    expect(page.postMessage).toHaveBeenCalledWith({ upArtifact: "annotate", on: true }, "*");
  });
});

it("a note about an artifact is a context record the server accepts, pinned to its version", () => {
  const note = artifactNote({
    artifact: { id: ArtifactId.make("a1"), title: "Metrics" },
    version: 3,
    pick: {
      label: "Total",
      selector: "td:nth-child(2)",
      html: "<td>12</td>",
      tag: "td",
      rect: { x: 0, y: 0, width: 10, height: 10 },
    },
    comment: "  Round this ",
    noteId: "artifact-1",
  });
  const context = decodeContext(note.context);
  expect(context.records[0]).toMatchObject({
    pageUrl: "artifact://a1@v3",
    comment: "Round this",
    elements: [{ selector: "td:nth-child(2)" }],
  });
  expect(note.text).toContain(context.records[0]!.contextId);
});

const environmentId = EnvironmentId.make("env");
const author = { kind: "user", id: null, name: "You" } as const;
const artifact = (id: string, title: string, over: Partial<ScopedArtifact> = {}) =>
  ({
    environmentId,
    id: ArtifactId.make(id),
    projectId: "p1" as never,
    title,
    tags: [],
    kind: "html",
    currentVersion: 3,
    createdBy: author,
    sourceThreadId: null,
    sourceRunId: null,
    archivedAt: null,
    createdAt: "2026-12-22T10:00:00.000Z",
    updatedAt: "2026-12-22T10:00:00.000Z",
    lastChange: { author, summary: "", createdAt: "2026-12-22T10:00:00.000Z" },
    ...over,
  }) satisfies ScopedArtifact;

it("the list's one menu holds the look and every filter, and leads back to all of them", () => {
  const chat = { environmentId, threadId: ThreadId.make("t1") };
  const artifacts = [
    artifact("a1", "Metrics", { tags: ["weekly" as never] }),
    artifact("a2", "Launch map", { projectId: "p2" as never, sourceThreadId: chat.threadId }),
    artifact("a3", "Old plan", { archivedAt: "2026-12-22T11:00:00.000Z" }),
  ];
  let view: ArtifactListView = "grid";
  // What a phone stored before This chat existed still counts.
  let filters = decodeFilters({ tags: [], archived: false });
  let projectKey: string | null = null;
  const gt = ((parts: TemplateStringsArray, ...values: ReadonlyArray<object>) =>
    typeof parts === "object" && "raw" in parts
      ? String.raw(parts, ...values.map((value) => Object.values(value)[0]))
      : gt) as never;
  const menu = () =>
    artifactListMenu(
      {
        artifacts,
        projects: ["p1", "p2", "p3"].map((id) => ({ environmentId, id, title: `Project ${id}` })),
        computerOf: () => undefined,
        view,
        filters,
        projectKey,
        onView: (next) => (view = next),
        onFilters: (next) => (filters = next),
        onProject: (next) => (projectKey = next),
      },
      gt,
    );
  const rows = (items: ReadonlyArray<AppBarMenuItem>): ReadonlyArray<AppBarMenuItem> =>
    items.flatMap((item) => ("items" in item ? [item, ...rows(item.items)] : [item]));
  const choose = (id: string) => {
    const row = rows(menu().items).find((item) => item.id === id);
    if (!row || "items" in row) throw new Error(`No choice ${id}`);
    row.onPress();
  };
  const shown = (query = "") =>
    matchingArtifacts(artifacts, filters, query, chat).map(({ id }) => id);

  expect(menu().title).toBe("View and filters");
  expect(shown()).toEqual(["a1", "a2"]);
  expect(shown("LAUNCH")).toEqual(["a2"]);
  // A project without an artifact would only lead to an empty list.
  expect(rows(menu().items).map((item) => item.id)).not.toContain("project:env:p3");
  choose("view:list");
  expect(view).toBe("list");
  choose("this-chat");
  expect(shown()).toEqual(["a2"]);
  expect(menu().title).toBe("View and filters, 1 applied");
  choose("this-chat");
  choose("archived");
  expect(shown()).toEqual(["a1", "a2", "a3"]);
  choose("tag:weekly");
  expect(shown()).toEqual(["a1"]);
  choose("project:env:p1");
  expect(projectKey).toBe("env:p1");
  expect(menu().title).toBe("View and filters, 3 applied");
  choose("reset");
  expect([shown(), projectKey, view]).toEqual([["a1", "a2"], null, "list"]);
});

it("names an older version until Back to latest, and an update only while it loads", () => {
  const versions = createShownVersions();
  const ref = { environmentId, id: ArtifactId.make("a1") };
  const state = (current: number, onScreen: number, over: object = {}) =>
    artifactViewerState({
      annotating: false,
      showsData: false,
      shown: versions.read(ref) ?? current,
      current,
      onScreen,
      failed: false,
      ...over,
    });
  expect(state(3, 3)).toBeNull();
  expect(state(4, 3)).toBe("updating");
  expect(state(4, 3, { failed: true })).toBeNull();
  expect(state(4, 3, { annotating: true })).toBe("annotating");
  // What a link to v2 or a row of the versions does.
  versions.show(ref, 2);
  expect(state(4, 2)).toBe("old");
  expect(state(5, 2)).toBe("old");
  // Back to latest, which also follows what comes after.
  versions.show(ref, null);
  expect(state(5, 5)).toBeNull();
});
