import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import { createShownVersions } from "@t3tools/tasks-client/artifacts/artifactKeys";
import {
  artifactChat,
  ArtifactFilters,
  type ArtifactListView,
  matchingArtifacts,
  type ScopedArtifact,
} from "@t3tools/tasks-client/artifacts/artifactLists";
import {
  answerArtifactSend,
  ARTIFACT_MAX_MESSAGE_LENGTH,
} from "@t3tools/tasks-client/artifacts/pageMessages";
import { artifactPageParts, inlineArtifactAssets } from "@t3tools/tasks-contracts/artifactDocument";
import { ARTIFACT_MAX_ASSET_BYTES, ArtifactId } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import type { AppBarMenuItem } from "../../components/ui/AppBar.types";
import { artifactListMenu } from "./artifactListMenu";
import { artifactNote } from "./artifactNote";
import {
  artifactHostScript,
  artifactPageBatches,
  loadPageScript,
  readHostMessage,
} from "./artifactPageHost";
import { artifactTapGate } from "./artifactTapGate";
import { artifactViewerState, PAGE_QUIET_MS, watchPage } from "./viewerState";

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

  it("sends one message for each tap on the page, and answers the page either way", async () => {
    const sent: string[] = [];
    const taps = artifactTapGate();
    const tap = (movedBy = 0) => {
      const at = (pageX: number) => ({ nativeEvent: { touches: [{}], pageX, pageY: 0 } }) as never;
      taps.handlers.onTouchStart(at(0));
      taps.handlers.onTouchMove(at(movedBy));
      taps.handlers.onTouchEnd();
    };
    const answer = (text: string, send = async (said: string) => void sent.push(said)) => {
      // iOS says "active" for a page the app itself just ran a script in, tapped or not.
      const message = readHostMessage(
        posted({ upArtifact: "send", id: 7, text }, { active: true }),
        SECRET,
      );
      if (message?.type !== "send") throw new Error("Not a send");
      return answerArtifactSend(taps.pass(message), send);
    };
    const refused = { upArtifact: "sent", id: 7, error: expect.any(String) };
    expect(await answer("On load")).toEqual(refused);
    tap(40);
    expect(await answer("After a scroll")).toEqual(refused);
    tap();
    expect(await answer("x".repeat(ARTIFACT_MAX_MESSAGE_LENGTH + 1))).toEqual(refused);
    tap();
    expect(await answer("  ")).toEqual(refused);
    expect(sent).toEqual([]);
    tap();
    expect(await answer("Ship A")).toEqual({ upArtifact: "sent", id: 7, error: null });
    expect(await answer("Ship A again")).toEqual(refused);
    expect(sent).toEqual(["Ship A"]);
    tap();
    expect(await answer("Ship A", () => Promise.reject(new Error("No chat")))).toEqual({
      upArtifact: "sent",
      id: 7,
      error: "No chat",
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

it("hands over the largest page in batches a web view takes, and arrives as the same document", () => {
  // Android's web view shows nothing, and says nothing, for a document over 20 MiB.
  const file = (letter: string) =>
    `data:video/mp4;base64,${letter.repeat((ARTIFACT_MAX_ASSET_BYTES * 4) / 3)}`;
  // "constructor" is a name a file may have.
  const assets = { "a.mp4": file("A"), "b.mp4": file("B"), constructor: file("C") };
  const content = `<video src="asset:a.mp4"></video><video src="asset:constructor"></video>${"\u{1F600}".repeat(600_000)}<i>asset:a.mp4 asset:none.png</i>`;
  const theme = { appearance: "dark", variables: { "--background": "#000" } } as const;
  const parts = artifactPageParts({
    version: 1,
    content,
    data: '{"text":"</script>"}',
    state: null,
    assets,
    theme,
  });
  const asked: string[] = [];
  const frame = { srcdoc: "", setAttribute: vi.fn() };
  const add = vi.fn();
  const window: Record<string, unknown> = {
    ReactNativeWebView: { postMessage: (raw: string) => asked.push(raw) },
  };
  const listeners: Record<string, () => void> = {};
  new Function("window", "frames", "addEventListener", "document", artifactHostScript(SECRET))(
    window,
    [],
    (type: string, listener: () => void) => (listeners[type] = listener),
    { createElement: () => frame, body: { appendChild: add } },
  );
  listeners.DOMContentLoaded!();
  const batches = artifactPageBatches(parts, assets);
  let longest = 0;
  for (let raw = asked.shift(); raw !== undefined; raw = asked.shift()) {
    expect(readHostMessage(raw, SECRET)?.type).toBe("batch");
    const script = loadPageScript(batches.next().value ?? null);
    longest = Math.max(longest, script.length);
    new Function("window", script)(window);
  }
  expect(longest).toBeLessThan(2 * 1024 * 1024);
  expect(frame.setAttribute).toHaveBeenCalledWith("sandbox", "allow-scripts");
  expect(add).toHaveBeenCalledTimes(1);
  // Compared as booleans: a difference would print the page.
  expect(
    frame.srcdoc.endsWith(`<body>${inlineArtifactAssets(content, assets)}</body></html>`),
  ).toBe(true);
  const boot = /\}\)\((\{"version".*?\})\)<\/script>/s.exec(frame.srcdoc)![1]!;
  const { assets: files, ...rest } = JSON.parse(boot) as { readonly assets: typeof assets };
  expect(rest).toEqual({ version: 1, data: { text: "</script>" }, state: {}, theme });
  expect(Object.entries(files).every(([name, url]) => assets[name as "a.mp4"] === url)).toBe(true);
  expect(Object.keys(files)).toEqual(Object.keys(assets));
});

it("holds a file twice only in a page that may ask for it by name", () => {
  const assets = { "a.png": "data:image/png;base64,AA==", "b.png": "data:image/png;base64,BB==" };
  const copies = (content: string, data: string | null = null) => {
    const theme = { appearance: "dark", variables: {} } as const;
    const parts = artifactPageParts({ version: 1, content, data, state: null, assets, theme });
    return Object.keys(assets).map(
      (name) => parts.filter((part) => typeof part !== "string" && part.asset === name).length,
    );
  };
  const picture = '<img src="asset:a.png">';
  // Only a script can want a file the markup does not name.
  expect(copies(picture)).toEqual([1, 1]);
  expect(copies(`${picture}<script>show(upArtifact.asset(name))</script>`)).toEqual([2, 1]);
  expect(copies(`${picture}<script>const { asset } = upArtifact</script>`)).toEqual([2, 1]);
  expect(copies(picture, '{"button":"<b onclick=show(upArtifact.asset(1))>"}')).toEqual([2, 1]);
});

it("says a page didn't load once it stays silent, and takes that back for one that was only slow", () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  let failed = false;
  const watch = watchPage((quiet) => (failed = quiet));
  const after = (ms: number) => {
    vi.advanceTimersByTime(ms);
    return failed;
  };
  watch.heard(false);
  expect(after(PAGE_QUIET_MS - 1)).toBe(false);
  // Every batch it asks for is a sign of life, however long they take together.
  watch.heard(false);
  expect(after(PAGE_QUIET_MS - 1)).toBe(false);
  // What a document the web view refused does: nothing, for good.
  expect(after(1)).toBe(true);
  watch.heard(true);
  expect(after(PAGE_QUIET_MS * 10)).toBe(false);
  // A page that is up may be silent, also after it has saved something.
  watch.heard(false);
  expect(after(PAGE_QUIET_MS * 10)).toBe(false);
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

it("a message goes to the chat beside the artifact, or else to the one it came from", () => {
  const chatOf = (over: Partial<ScopedArtifact>, beside: string | null, existing: string[]) =>
    artifactChat(
      artifact("a1", "Metrics", over),
      beside === null ? null : { environmentId, threadId: ThreadId.make(beside) },
      ({ threadId }) => (existing.includes(threadId) ? threadId : null),
    );
  const source = { sourceThreadId: ThreadId.make("source") };
  expect(chatOf(source, "beside", ["beside", "source"])).toBe("beside");
  expect(chatOf(source, null, ["beside", "source"])).toBe("source");
  // A new chat without a message is not there to send to yet.
  expect(chatOf(source, "draft", ["source"])).toBe("source");
  expect(chatOf({}, null, ["source"])).toBeNull();
  expect(chatOf(source, null, [])).toBeNull();
});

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
