import "~/index.css";

import { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ArtifactId } from "@t3tools/tasks-contracts/v1";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import {
  artifactKey,
  artifactTabTitles,
} from "../../../../packages/tasks-web/src/artifacts/artifactTabs";
import { ArtifactAutoOpen } from "../../../../packages/tasks-web/src/artifacts/ui/ArtifactAutoOpen";
import ArtifactsPanel, {
  ArtifactTabPanel,
} from "../../../../packages/tasks-web/src/artifacts/ui/ArtifactsPanel";
import ArtifactsRoute from "../../../../packages/tasks-web/src/artifacts/ui/ArtifactsRoute";
import MarkdownEditor from "../../../../packages/tasks-web/src/markdown/MarkdownEditor";
import { installFakeArtifactServer } from "../../test/fakeArtifactServer";
import { ENVIRONMENT_ID, installFakeEnvironment } from "../../test/fakeEnvironment";
import { render } from "../../test/render";
import ChatMarkdown from "../components/ChatMarkdown";
import { selectThreadRightPanelState, useRightPanelStore } from "../rightPanelStore";

const environmentId = ENVIRONMENT_ID;

/** The chat on screen, with a panel that no other test touched. */
function chat(name: string) {
  const threadId = ThreadId.make(name);
  const ref = { environmentId, threadId };
  return {
    threadId,
    ref,
    panel: () => {
      const state = selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref);
      return {
        isOpen: state.isOpen,
        active: state.activeSurfaceId,
        tabs: state.surfaces.map((surface) => surface.id),
      };
    },
    [Symbol.dispose]: () => useRightPanelStore.getState().removeThread(ref),
  };
}

const tabOf = (id: string) => `feature:artifacts.artifact:${environmentId}:${id}`;

/** Renders on the chat's own route, which is how the app knows the chat on screen. */
async function renderInChat(threadId: ThreadId, ui: ReactNode) {
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/$environmentId/$threadId",
        component: () => ui,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [`/${environmentId}/${threadId}`] }),
  });
  return render(<RouterProvider router={router as never} />, { router: false });
}

/** Wide enough for a panel beside the chat, unless the test says otherwise. */
async function viewport(width: number, height = 800) {
  const before = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(width, height);
  return { [Symbol.asyncDispose]: () => page.viewport(before.width, before.height) };
}

const panelProps = (threadId: ThreadId) => ({ environmentId, threadId, projectId: null });

const Viewer = (props: { readonly threadId: ThreadId; readonly id: ArtifactId }) => (
  <div className="flex" style={{ width: 520, height: 600 }}>
    <ArtifactTabPanel {...panelProps(props.threadId)} instanceId={`${environmentId}:${props.id}`} />
  </div>
);

describe("the Artifacts list", () => {
  it("opens as Thumbnails without running a page, and remembers List", async () => {
    using _storage = {
      [Symbol.dispose]: () => localStorage.removeItem("upcomputer:artifacts:view"),
    };
    using _environment = installFakeEnvironment([]);
    using server = installFakeArtifactServer();
    using beside = chat("list-chat");
    server.create({
      id: "metrics",
      title: "Weekly metrics",
      content: "<p>42</p>",
      tags: ["growth"],
    });
    server.create({
      id: "notes",
      title: "Launch notes",
      kind: "markdown",
      content: "- **One** thing\n\n![Logo](asset:logo.png)",
      images: ["logo.png"],
    });
    const panel = (
      <div className="flex" style={{ width: 520, height: 600 }}>
        <ArtifactsPanel {...panelProps(beside.threadId)} />
      </div>
    );
    await using screen = await render(panel);

    const tile = (id: string) => screen.container.querySelector(`[data-artifact-tile="${id}"]`);
    await expect.poll(() => tile("metrics")?.querySelector("img")?.src).toMatch(/^data:image\/png/);
    await expect.poll(() => tile("notes")?.querySelector("strong")?.textContent).toBe("One");
    await expect
      .poll(() => tile("notes")?.querySelector('img[alt="Logo"]')?.checkVisibility())
      .toBe(true);
    expect(screen.container.querySelector("iframe")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "View and filters" }));
    await expect
      .element(page.getByRole("button", { name: "Thumbnails" }))
      .toHaveAttribute("aria-pressed", "true");
    await userEvent.click(page.getByRole("button", { name: "List" }));
    await expect
      .poll(() => screen.container.querySelectorAll("[data-artifact-row]").length)
      .toBe(2);
    expect(tile("metrics")).toBeNull();

    await screen.unmount();
    await using again = await render(panel);
    await expect.poll(() => again.container.querySelectorAll("[data-artifact-row]").length).toBe(2);
    await userEvent.click(again.getByRole("button", { name: "Weekly metrics" }));
    expect(beside.panel()).toEqual({
      isOpen: true,
      active: tabOf("metrics"),
      tabs: [tabOf("metrics")],
    });
  });

  it("renames, archives and brings back an artifact from its right-click menu", async () => {
    using _storage = {
      [Symbol.dispose]: () => {
        localStorage.removeItem("upcomputer:artifacts:view");
        localStorage.removeItem("upcomputer:artifacts:filters:panel");
        localStorage.removeItem("upcomputer:artifact-tab-titles:v1");
      },
    };
    using _environment = installFakeEnvironment([]);
    using server = installFakeArtifactServer();
    using beside = chat("menu-chat");
    const id = server.create({ id: "drafts", title: "X post drafts", content: "<p>1</p>" });
    await using screen = await render(
      <div className="flex">
        <div className="flex" style={{ width: 520, height: 600 }}>
          <ArtifactsPanel {...panelProps(beside.threadId)} />
        </div>
        <Viewer threadId={beside.threadId} id={id} />
      </div>,
    );
    const list = screen.container.querySelector<HTMLElement>(".flex > .flex")!;
    const item = () => list.querySelector<HTMLElement>("[data-artifact-tile], [data-artifact-row]");
    const openMenu = () => userEvent.click(item()!, { button: "right" });
    const choose = async (name: string) => {
      await openMenu();
      await userEvent.click(page.getByRole("menuitem", { name, exact: true }));
    };
    const field = screen.getByRole("textbox", { name: "Artifact title" });
    /** Selects text in the field and lets go of the mouse above it, still on the card or row. */
    const selectPastField = () =>
      userEvent.dragAndDrop(field, item()!, {
        sourcePosition: { x: 60, y: 10 },
        targetPosition: { x: 100, y: 3 },
        steps: 4,
      });
    await expect.element(screen.getByTitle("X post drafts v1")).toBeVisible();
    await expect.poll(item).not.toBeNull();
    const before = server.artifact(id);
    artifactTabTitles.remember(artifactKey({ environmentId, id }), "X post drafts");

    await openMenu();
    await expect
      .poll(() =>
        page
          .getByRole("menuitem")
          .elements()
          .map((entry) => entry.textContent),
      )
      .toEqual(["Rename", "Archive"]);
    await userEvent.click(page.getByRole("menuitem", { name: "Rename" }));
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("Post ideas");
    await selectPastField();
    expect(beside.panel().tabs).toEqual([]);
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByTitle("Post ideas v1")).toBeVisible();
    await expect.element(field).not.toBeInTheDocument();
    expect(item()?.textContent).toContain("Post ideas");
    expect(artifactTabTitles.read(artifactKey({ environmentId, id }))).toBe("Post ideas");
    expect(server.artifact(id)).toEqual({
      ...before,
      title: "Post ideas",
      updatedAt: expect.any(String),
    });
    expect(server.versions(id)).toHaveLength(1);

    await choose("Rename");
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("Never mind{Escape}");
    await expect.element(field).not.toBeInTheDocument();
    await choose("Rename");
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("  {Enter}");
    await expect.element(field).not.toBeInTheDocument();
    expect(server.artifact(id)?.title).toBe("Post ideas");
    // Neither the menu nor the field opened the artifact.
    expect(beside.panel().tabs).toEqual([]);

    await choose("Archive");
    await expect.poll(item).toBeNull();
    expect(server.artifact(id)?.archivedAt).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "View and filters" }));
    await userEvent.click(page.getByRole("switch", { name: "Show archived" }));
    await userEvent.click(page.getByRole("button", { name: "List", exact: true }));
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => item()?.matches("[data-artifact-row]")).toBe(true);
    await choose("Unarchive");
    await expect.poll(() => server.artifact(id)?.archivedAt).toBeNull();
    await expect.poll(() => item()?.querySelector("[data-artifact-archived]")).toBeNull();

    await choose("Rename");
    await expect.element(field).toHaveFocus();
    await selectPastField();
    expect(beside.panel().tabs).toEqual([]);
    await expect.element(field).toHaveFocus();
  });

  it("shows only what this chat made, also past the list's limit", async () => {
    using _storage = {
      [Symbol.dispose]: () => localStorage.removeItem("upcomputer:artifacts:filters:panel"),
    };
    using _environment = installFakeEnvironment([]);
    using server = installFakeArtifactServer();
    using beside = chat("this-chat");
    using empty = chat("quiet-chat");
    server.create({ id: "far", title: "First", threadId: beside.threadId, unlisted: true });
    server.create({ id: "mine", title: "Mine", threadId: beside.threadId });
    server.create({ id: "other", title: "Other", threadId: ThreadId.make("other-chat") });
    server.create({ id: "loose", title: "Loose" });
    const panel = (threadId: ThreadId) => (
      <div className="flex" style={{ width: 520, height: 600 }}>
        <ArtifactsPanel {...panelProps(threadId)} />
      </div>
    );
    await using screen = await render(panel(beside.threadId));
    const shown = () =>
      [...screen.container.querySelectorAll<HTMLElement>("[data-artifact-tile]")].map(
        (tile) => tile.dataset.artifactTile,
      );
    await expect.poll(shown).toEqual(["loose", "other", "mine"]);

    await userEvent.click(screen.getByRole("button", { name: "View and filters" }));
    const thisChat = page.getByRole("switch", { name: "This chat" });
    await expect.element(thisChat).not.toBeChecked();
    await userEvent.click(thisChat);
    await expect.poll(shown).toEqual(["mine", "far"]);
    await expect
      .element(screen.getByRole("button", { name: "View and filters, 1 applied" }))
      .toBeInTheDocument();
    server.create({ id: "next", title: "Next", threadId: beside.threadId });
    await expect.poll(shown).toEqual(["next", "mine", "far"]);

    await screen.rerender(panel(empty.threadId));
    await expect
      .element(screen.getByText("No artifacts match the current filters"))
      .toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: "Reset" }));
    await expect.poll(shown).toEqual(["next", "loose", "other", "mine"]);
  });
});

describe("the Artifacts page", () => {
  /** The page on its own address, beside the home page that "back" leads to. */
  async function renderPage() {
    const root = createRootRoute({ component: Outlet });
    const route = (path: string, component: () => ReactNode) =>
      createRoute({ getParentRoute: () => root, path, component });
    const router = createRouter({
      routeTree: root.addChildren([
        route("/", () => <p>Home</p>),
        route("/artifacts", () => <ArtifactsRoute />),
      ]),
      history: createMemoryHistory({ initialEntries: ["/artifacts"] }),
    });
    const screen = await render(<RouterProvider router={router as never} />, { router: false });
    return Object.assign(screen, { path: () => router.state.location.pathname });
  }

  it("keeps search and everything else behind its two header buttons", async () => {
    await using _viewport = await viewport(1200);
    using _storage = {
      [Symbol.dispose]: () => localStorage.removeItem("upcomputer:artifacts:filters:page"),
    };
    using _environment = installFakeEnvironment([]);
    using server = installFakeArtifactServer();
    server.create({ id: "metrics", title: "Weekly metrics" });
    server.create({ id: "notes", title: "Launch notes" });
    server.create({ id: "old", title: "Old funnel", archived: true });
    await using screen = await renderPage();
    const titles = () =>
      [...screen.container.querySelectorAll<HTMLElement>("[data-artifact-tile]")].map(
        (tile) => tile.dataset.artifactTile,
      );
    const controls = () =>
      [...screen.container.querySelectorAll("button, input, [role=combobox]")]
        .filter((control) => control.checkVisibility() && !control.closest("[data-artifact-tile]"))
        .map((control) => control.getAttribute("aria-label"));
    await expect.poll(titles).toEqual(["notes", "metrics"]);
    expect(controls()).toEqual(["Search artifacts", "View and filters"]);

    // Escape in the field closes the search; it does not leave the page.
    await userEvent.click(screen.getByRole("button", { name: "Search artifacts" }));
    await userEvent.keyboard("week");
    await expect.poll(titles).toEqual(["metrics"]);
    await userEvent.keyboard("{Escape}");
    await expect.poll(titles).toEqual(["notes", "metrics"]);
    expect(controls()).toEqual(["Search artifacts", "View and filters"]);
    expect(screen.path()).toBe("/artifacts");

    const dot = () => screen.container.querySelector("[data-artifact-filtered]");
    expect(dot()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "View and filters" }));
    // The page is beside no chat.
    await expect.element(page.getByRole("switch")).toHaveAccessibleName("Show archived");
    await userEvent.click(page.getByRole("switch", { name: "Show archived" }));
    await expect.poll(titles).toEqual(["old", "notes", "metrics"]);
    expect(dot()?.checkVisibility()).toBe(true);
    expect(controls()).toEqual(["Search artifacts", "View and filters, 1 applied"]);
    const marks = screen.container.querySelectorAll("[data-artifact-archived]");
    expect([...marks].map((mark) => mark.textContent)).toEqual(["Archived"]);
    await userEvent.click(page.getByRole("button", { name: "Reset" }));
    await expect.poll(titles).toEqual(["notes", "metrics"]);
    expect(dot()).toBeNull();
  });
});

describe("the viewer", () => {
  it("shows an older version, goes back to the latest, and restores", async () => {
    using server = installFakeArtifactServer();
    using beside = chat("versions-chat");
    const id = server.create({ id: "versions", title: "Funnel", content: "<p>one</p>" });
    server.update(id, { content: "<p>two</p>", summary: "Second week" });
    await using screen = await render(<Viewer threadId={beside.threadId} id={id} />);
    const menu = screen.getByRole("button", { name: "Artifact menu" });
    const pill = () => screen.container.querySelector("[data-artifact-pill]")?.textContent;
    const versionRow = (version: number) =>
      page.elementLocator(document.querySelector(`[data-artifact-version="${version}"] button`)!);

    await expect.element(screen.getByTitle("Funnel v2")).toBeVisible();
    // Nothing but the page and its one button.
    expect(screen.container.querySelectorAll("button")).toHaveLength(1);
    expect(pill()).toBeUndefined();

    await userEvent.click(menu);
    await userEvent.click(page.getByRole("button", { name: /^Versions/ }));
    await expect.element(page.getByText("Second week")).toBeVisible();
    await userEvent.click(versionRow(1));
    await expect.element(screen.getByTitle("Funnel v1")).toBeVisible();
    expect(pill()).toBe("v1·Back to latest");
    await userEvent.click(screen.getByRole("button", { name: "Back to latest" }));
    await expect.element(screen.getByTitle("Funnel v2")).toBeVisible();
    expect(pill()).toBeUndefined();

    await userEvent.click(menu);
    await userEvent.click(page.getByRole("button", { name: /^Versions/ }));
    await userEvent.click(versionRow(1));
    await expect.element(screen.getByTitle("Funnel v1")).toBeVisible();
    await userEvent.click(menu);
    await userEvent.click(page.getByRole("button", { name: "Restore v1" }));
    await expect.element(screen.getByTitle("Funnel v3")).toBeVisible();
    expect(pill()).toBeUndefined();
    expect(server.versions(id).at(-1)).toMatchObject({
      content: "<p>one</p>",
      summary: "Restored v1",
    });
  });

  it("keeps the colors a page names itself, and follows the app's theme with the rest", async () => {
    using server = installFakeArtifactServer();
    using beside = chat("theme-chat");
    const id = server.create({
      id: "theme",
      title: "Prices",
      content: `<style>
        html { --muted: #112233; }
        @layer page { :root { --accent: #445566; } }
        :root { --border: var(--border, #ddd); }
      </style>
      <script>
        const report = () => {
          const style = getComputedStyle(document.documentElement);
          const names = ["--muted", "--accent", "--border", "--card"];
          upArtifact.setState(Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name)])));
        };
        addEventListener("load", report);
        addEventListener("message", report);
      </script>`,
    });
    await using screen = await render(<Viewer threadId={beside.threadId} id={id} />);
    const colors = () => JSON.parse(server.versions(id)[0]?.state ?? "{}");
    await expect.poll(() => colors()["--card"]).toMatch(/^#/);
    const variables = {
      "--muted": "#000001",
      "--accent": "#000002",
      "--border": "#000003",
      "--card": "#000004",
    };
    screen.container
      .querySelector("iframe")!
      .contentWindow!.frames[0]!.postMessage(
        { upArtifact: "theme", theme: { appearance: "dark", variables } },
        "*",
      );
    await expect.poll(colors).toEqual({
      "--muted": "#112233",
      "--accent": "#445566",
      "--border": "#000003",
      "--card": "#000004",
    });
  });

  it("follows a bot's update, and keeps what the person did in the page", async () => {
    using server = installFakeArtifactServer();
    using beside = chat("update-chat");
    const id = server.create({
      id: "live",
      title: "Budget",
      content: `<script>
        addEventListener("load", () => {
          if (upArtifact.getState().range) return;
          upArtifact.setState({ range: "week" });
        });
      </script>`,
      data: '{"total":1}',
    });
    await using screen = await render(<Viewer threadId={beside.threadId} id={id} />);
    await expect.element(screen.getByTitle("Budget v1")).toBeVisible();
    await expect.poll(() => server.versions(id)[0]?.state).toBe('{"range":"week"}');

    server.update(id, { data: '{"total":2}', summary: "New total" });
    await expect.element(screen.getByTitle("Budget v2")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Artifact menu" }));
    await userEvent.click(page.getByRole("button", { name: "Data", exact: true }));
    await expect.element(screen.getByText('"total": 2')).toBeVisible();
    expect(server.versions(id)[1]?.state).toBe('{"range":"week"}');
  });

  it("keeps what the person did when they look at the data and come back", async () => {
    using server = installFakeArtifactServer();
    using beside = chat("data-chat");
    const id = server.create({
      id: "ticks",
      title: "Checklist",
      // Each time the page is built it ticks one more row and, as many pages do, saves them all.
      content: `<script>
        const ticked = upArtifact.getState().ticked ?? [];
        upArtifact.setState({ ticked: [...ticked, ticked.length + 1] });
      </script>`,
      data: '{"rows":3}',
    });
    await using screen = await render(<Viewer threadId={beside.threadId} id={id} />);
    await expect.poll(() => server.versions(id)[0]?.state).toBe('{"ticked":[1]}');
    await userEvent.click(screen.getByRole("button", { name: "Artifact menu" }));
    await userEvent.click(page.getByRole("button", { name: "Data", exact: true }));
    await expect.element(screen.getByText('"rows": 3')).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await expect.poll(() => server.versions(id)[0]?.state).toBe('{"ticked":[1,2]}');
  });

  it("shows a document's bundled images and opens the artifacts it links to", async () => {
    using server = installFakeArtifactServer();
    using beside = chat("document-chat");
    const linked = server.create({ id: "past-limit", title: "Old funnel", unlisted: true });
    const id = server.create({
      id: "document",
      title: "Report",
      kind: "markdown",
      content: `![Logo](asset:logo.png)\n\n![Other](data:image/png;base64,WHATEVER)\n\nSee [the funnel](artifact://${linked}).`,
      images: ["logo.png"],
    });
    await using screen = await renderInChat(
      beside.threadId,
      <Viewer threadId={beside.threadId} id={id} />,
    );
    const logo = () => screen.container.querySelector<HTMLImageElement>('img[alt="Logo"]');
    await expect.poll(() => logo()?.naturalWidth).toBe(1);
    expect(screen.container.querySelector('[src*="WHATEVER"]')).toBeNull();
    // The list does not hold this one, so the server is asked for it by its id.
    await userEvent.click(screen.getByRole("link", { name: "Artifact, Old funnel" }));
    expect(beside.panel().tabs).toEqual([tabOf(linked)]);
    await using old = await render(<Viewer threadId={beside.threadId} id={linked} />);
    await expect.element(old.getByTitle("Old funnel v1")).toBeVisible();
  });
});

describe("artifact links", () => {
  it("name the artifact in a reply, preview it on hover, and open the version they pin", async () => {
    await using _viewport = await viewport(1400);
    using server = installFakeArtifactServer();
    using onScreen = chat("link-chat");
    const id = server.create({
      id: "linked",
      title: "Cohorts",
      content: "<p>one</p>",
      tags: ["growth"],
    });
    server.update(id, { content: "<p>two</p>", summary: "Second week" });
    await using screen = await renderInChat(
      onScreen.threadId,
      <ChatMarkdown
        cwd={undefined}
        environmentId={environmentId}
        text={`See [the old title](artifact://${id}) and [the first one](artifact://${id}@v1).`}
      />,
    );
    const links = screen.getByRole("link", { name: "Artifact, Cohorts" });
    await expect.element(links.nth(1)).toHaveTextContent("Cohortsv1");
    await expect.element(links.nth(0)).not.toHaveTextContent("v");

    await userEvent.hover(links.nth(0));
    await expect.element(page.getByText("Second week")).toBeVisible();
    await expect.element(page.getByText("growth")).toBeVisible();

    await userEvent.click(links.nth(1));
    expect(onScreen.panel()).toEqual({ isOpen: true, active: tabOf(id), tabs: [tabOf(id)] });
    await using viewer = await render(<Viewer threadId={onScreen.threadId} id={id} />);
    await expect.element(viewer.getByTitle("Cohorts v1")).toBeVisible();

    // The other link follows the latest, in the same tab.
    await userEvent.click(links.nth(0));
    await expect.element(viewer.getByTitle("Cohorts v2")).toBeVisible();
    expect(onScreen.panel().tabs).toEqual([tabOf(id)]);
  });

  it("open from a task's description too", async () => {
    await using _viewport = await viewport(1400);
    using server = installFakeArtifactServer();
    using onScreen = chat("description-chat");
    const id = server.create({ id: "described", title: "Roadmap", content: "<p>one</p>" });
    await using screen = await renderInChat(
      onScreen.threadId,
      <MarkdownEditor
        value={`Based on [the roadmap](artifact://${id}).`}
        onChange={() => {}}
        ariaLabel="Description"
        environmentId={environmentId}
      />,
    );
    const link = screen.getByText("the roadmap");
    await userEvent.hover(link);
    await expect.element(page.getByText("First version")).toBeVisible();
    await userEvent.click(link);
    await expect
      .poll(onScreen.panel)
      .toEqual({ isOpen: true, active: tabOf(id), tabs: [tabOf(id)] });
  });
});

describe("a new artifact", () => {
  it("opens beside the chat it was made in, once, and never takes over an open tab", async () => {
    await using _viewport = await viewport(1400);
    using server = installFakeArtifactServer();
    using onScreen = chat("auto-chat");
    using other = chat("other-chat");
    await using _screen = await renderInChat(onScreen.threadId, <ArtifactAutoOpen />);
    await vi.waitFor(() => expect(server.watched()).toBe(true));

    server.create({ id: "elsewhere", title: "Elsewhere", threadId: other.threadId });
    const first = server.create({ id: "first", title: "First", threadId: onScreen.threadId });
    await expect
      .poll(onScreen.panel)
      .toEqual({ isOpen: true, active: tabOf(first), tabs: [tabOf(first)] });
    expect(other.panel().tabs).toEqual([]);

    const second = server.create({ id: "second", title: "Second", threadId: onScreen.threadId });
    await expect
      .poll(onScreen.panel)
      .toEqual({ isOpen: true, active: tabOf(first), tabs: [tabOf(first), tabOf(second)] });

    // The person closed the panel: an update leaves it closed, a new artifact opens it again.
    useRightPanelStore.getState().close(onScreen.ref);
    server.update(first, { content: "<p>2</p>", summary: "Second" });
    const third = server.create({ id: "third", title: "Third", threadId: other.threadId });
    expect(third).toBe("third");
    const fourth = server.create({ id: "fourth", title: "Fourth", threadId: onScreen.threadId });
    await expect.poll(() => onScreen.panel().active).toBe(tabOf(fourth));
    expect(onScreen.panel().isOpen).toBe(true);
    expect(other.panel().tabs).toEqual([]);
  });

  it("stays a link where the panel would cover the chat", async () => {
    await using _viewport = await viewport(800);
    using server = installFakeArtifactServer();
    using onScreen = chat("narrow-chat");
    await using _screen = await renderInChat(onScreen.threadId, <ArtifactAutoOpen />);
    server.create({ id: "narrow", title: "Narrow", threadId: onScreen.threadId });
    expect(server.watched()).toBe(false);
    expect(onScreen.panel()).toEqual({ isOpen: false, active: null, tabs: [] });
  });
});
