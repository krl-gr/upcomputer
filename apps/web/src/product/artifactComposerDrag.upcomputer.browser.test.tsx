import "~/index.css";

import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { commands, page, userEvent } from "vite-plus/test/browser";

// The route loads ChatView lazily; importing it here keeps its first transform out of the timeout.
import "~/components/ChatView";
import { useRightPanelStore } from "~/rightPanelStore";
import { installFakeArtifactServer } from "../../test/fakeArtifactServer";
import {
  dispatchedCommands,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  rejectPendingCommand,
  threadWithHistory,
  type FakeDriver,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer; the app has no other seam for it
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

it("sends artifacts dragged from the gallery, the list and a tab as links agents can open", async () => {
  using _storage = {
    [Symbol.dispose]: () => localStorage.removeItem("upcomputer:artifacts:view"),
  };
  const before = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(1400, 800);
  await using _viewport = {
    [Symbol.asyncDispose]: () => page.viewport(before.width, before.height),
  };
  const thread = threadWithHistory("artifact-drag", 1);
  using _environment = installFakeEnvironment([thread], { acceptCommands: true });
  using server = installFakeArtifactServer();
  server.create({ id: "metrics", title: "Weekly [Q4] $x$ metrics", content: "<p>42</p>" });
  server.create({ id: "notes", title: "Launch notes", kind: "markdown", content: "One" });
  const threadRef = scopeThreadRef(ENVIRONMENT_ID, thread.id);
  const store = useRightPanelStore.getState();
  await using _app = await openApp(`/${ENVIRONMENT_ID}/${thread.id}`);
  store.openFeature(threadRef, "artifacts");

  const composer = page.getByTestId("composer-editor");
  const chips = composer.getByRole("link");
  const metrics = page.getByRole("button", { name: /^Weekly \[Q4\]/ });
  await userEvent.dragAndDrop(metrics, composer);
  await expect.element(chips).toHaveAccessibleName("Artifact, Weekly [Q4] $x$ metrics");

  await userEvent.click(page.getByRole("button", { name: "View and filters" }));
  await userEvent.click(page.getByRole("button", { name: "List", exact: true }));
  await userEvent.keyboard("{Escape}");
  await userEvent.dragAndDrop(page.getByRole("button", { name: "Launch notes" }), composer);
  await expect.element(chips.nth(1)).toHaveAccessibleName("Artifact, Launch notes");

  await userEvent.click(chips.nth(0));
  const tab = `feature:artifacts.artifact:${ENVIRONMENT_ID}:metrics`;
  await vi.waitFor(() =>
    expect(
      useRightPanelStore.getState().byThreadKey[`${ENVIRONMENT_ID}:${thread.id}`]?.activeSurfaceId,
    ).toBe(tab),
  );

  const tabButton = page.getByRole("button", { name: "Weekly [Q4] $x$ metrics", exact: true });
  // The open page is a frame between the tab and the composer. Forced: the drag turns it off.
  const openPage = page.getByTitle("Weekly [Q4] $x$ metrics v1");
  await expect.element(openPage).toBeVisible();
  const tabCopy = () => document.querySelector('body > [data-active-tab][aria-hidden="true"]');
  const dragOverPage = async () => {
    await tabButton.hover();
    await commands.pointerDown();
    await tabButton.hover({ position: { x: 4, y: 2 }, force: true });
    await openPage.hover({ position: { x: 60, y: 200 }, force: true });
    await openPage.hover({ position: { x: 40, y: 300 }, force: true });
    const { top } = openPage.element().getBoundingClientRect();
    await vi.waitFor(() =>
      expect(tabCopy()?.getBoundingClientRect().top).toBeGreaterThan(top + 200),
    );
  };

  await dragOverPage();
  await commands.pointerUp();
  await vi.waitFor(() => expect(tabCopy()).toBeNull());
  expect(getComputedStyle(openPage.element()).pointerEvents).toBe("auto");
  expect(chips.elements()).toHaveLength(2);

  await dragOverPage();
  await composer.hover({ position: { x: 10, y: 10 }, force: true });
  await composer.hover({ position: { x: 20, y: 14 }, force: true });
  await commands.pointerUp();
  await expect.element(chips.nth(2)).toHaveAccessibleName("Artifact, Weekly [Q4] $x$ metrics");

  // The insert focuses the editor on the next frame.
  await vi.waitFor(() =>
    expect(composer.element().contains(window.getSelection()?.anchorNode ?? null)).toBe(true),
  );
  await userEvent.keyboard("compare{Enter}");
  const metricsLink = "[Weekly \\[Q4\\] $x$ metrics](artifact://metrics)";
  await vi.waitFor(() =>
    expect(dispatchedCommands()).toContainEqual(
      expect.objectContaining({
        type: "message.dispatch",
        text: `${metricsLink} [Launch notes](artifact://notes) ${metricsLink} compare`,
      }),
    ),
  );
});

it("sends the person's message to the chat, and tells the page when it did not go", async () => {
  const thread = threadWithHistory("artifact-send", 1);
  using _environment = installFakeEnvironment([thread], {
    acceptCommands: true,
    holdCommand: (command) => command.type === "message.dispatch" && command.text === "Reject this",
  });
  using server = installFakeArtifactServer();
  const id = server.create({
    id: "decisions",
    title: "Decisions",
    content: `<style>body { padding: 0 } button { display: block; width: 100%; height: 100px }</style>
      <button data-text="Ship A, hold B">Good</button>
      <button data-text="Reject this">Refused</button>
      <button data-long>Long</button>
      <script>
        const send = (name, text) => upArtifact.sendMessage(text).then(
          () => upArtifact.setState({ [name]: "sent" }),
          (error) => upArtifact.setState({ [name]: error.message }),
        );
        for (const button of document.querySelectorAll("button"))
          button.onclick = () =>
            send(button.textContent, button.dataset.text ?? "x".repeat(20001));
        addEventListener("load", () => send("Script", "Nobody clicked"));
      </script>`,
  });
  await using _app = await openApp(`/${ENVIRONMENT_ID}/${thread.id}`);
  useRightPanelStore
    .getState()
    .openFeature(
      scopeThreadRef(ENVIRONMENT_ID, thread.id),
      `artifacts.artifact:${ENVIRONMENT_ID}:${id}`,
    );
  const answers = () => JSON.parse(server.versions(id)[0]?.state ?? "{}");
  // The page is a frame in a frame, which no locator reaches: the buttons fill three rows.
  const click = (row: number) =>
    page.getByTitle("Decisions v1").click({ position: { x: 50, y: row * 100 + 50 } });
  const sent = () =>
    dispatchedCommands().flatMap((command) =>
      command.type === "message.dispatch" ? [[command.threadId, command.text]] : [],
    );

  await expect.poll(answers).toEqual({ Script: expect.stringContaining("clicks or taps") });
  await click(2);
  await expect.poll(() => answers().Long).toContain("longer than 20000");
  expect(sent()).toEqual([]);

  await click(0);
  await expect.poll(() => answers().Good).toBe("sent");
  expect(sent()).toEqual([[thread.id, "Ship A, hold B"]]);

  await click(1);
  await vi.waitFor(() => expect(sent()).toHaveLength(2));
  await rejectPendingCommand("The chat is archived.");
  await expect.poll(() => answers().Refused).toContain("The chat is archived.");
});
