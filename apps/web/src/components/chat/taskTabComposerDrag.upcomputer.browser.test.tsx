import "~/index.css";

import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useRef } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { commands, page, userEvent, type Locator } from "vite-plus/test/browser";

import { artifactTabTitles } from "../../../../../packages/tasks-web/src/artifacts/artifactTabs.ts";
import { taskTabTitles } from "../../../../../packages/tasks-web/src/ui/taskTabTitles.ts";
import type { RightPanelSurface } from "~/rightPanelStore";
import { render } from "../../../test/render";
import { RightPanelTabs, type RightPanelTabsProps } from "../RightPanelTabs";
import {
  type ComposerDragItem,
  composerTaskDropTargetProps,
  useComposerTaskDrop,
} from "./composerTaskDrag";

const environmentId = EnvironmentId.make("environment-local");

function taskTab(taskId: string, title: string): RightPanelSurface {
  taskTabTitles.remember(`${environmentId}:${taskId}`, title);
  const featureSurfaceId = `tasks.task:${environmentId}:${taskId}`;
  return { id: `feature:${featureSurfaceId}`, kind: "feature", featureSurfaceId };
}

const FIRST_TASK = taskTab("task-1", "Ship the release notes");
const SECOND_TASK = taskTab("task-2", "Fix the flaky upload");
artifactTabTitles.remember(`${environmentId}:metrics`, "Weekly metrics");
const ARTIFACT: RightPanelSurface = {
  id: `feature:artifacts.artifact:${environmentId}:metrics`,
  kind: "feature",
  featureSurfaceId: `artifacts.artifact:${environmentId}:metrics`,
};
const DIFF: RightPanelSurface = { id: "diff", kind: "diff" };
const TASKS_LIST: RightPanelSurface = {
  id: "feature:tasks.workers",
  kind: "feature",
  featureSurfaceId: "tasks.workers",
};

function quoted(taskId: string, title: string) {
  return { environmentId, taskId, title };
}

function Harness(props: {
  readonly onMove: NonNullable<RightPanelTabsProps["onMoveSurfaces"]>;
  readonly onDragOver: (active: boolean) => void;
  readonly onDropItems: (items: ReadonlyArray<ComposerDragItem>) => void;
}) {
  const composer = useRef<HTMLFormElement>(null);
  useComposerTaskDrop(composer, {
    onDragOver: props.onDragOver,
    onDropItems: (items) => {
      props.onDropItems(items);
      return true;
    },
    onInsertRejected: () => {},
  });
  const noop = () => {};
  return (
    <>
      <div style={{ width: 800 }}>
        <RightPanelTabs
          mode="inline"
          keybindings={[]}
          getShortcutContext={() => ({
            terminalFocus: false,
            terminalOpen: false,
            previewFocus: false,
            previewOpen: false,
            isWeb: true,
            isDesktop: false,
          })}
          surfaces={[FIRST_TASK, DIFF, SECOND_TASK, TASKS_LIST, ARTIFACT]}
          environmentId={environmentId}
          activeSurfaceId={FIRST_TASK.id}
          pendingSurfaceIds={new Set()}
          previewSessions={{}}
          desktopByTabId={{}}
          terminalLabelsById={new Map()}
          onActivate={noop}
          onMoveSurfaces={props.onMove}
          onCloseSurface={noop}
          onCloseSelectedSurfaces={noop}
          onCloseOtherSurfaces={noop}
          onCloseSurfacesToRight={noop}
          onCloseAllSurfaces={noop}
          onCopyFilePath={noop}
          onAddBrowser={noop}
          onAddBrowserInProfile={noop}
          onAddTerminal={noop}
          onAddDiff={noop}
          onAddFiles={noop}
          onAddPullRequest={noop}
          onAddPullRequests={noop}
          onAddDevice={noop}
          browserAvailable
          terminalAvailable
          diffAvailable
          filesAvailable
          pullRequestAvailable
          pullRequestsAvailable
          deviceAvailable
        >
          {null}
        </RightPanelTabs>
      </div>
      <form
        ref={composer}
        aria-label="Composer"
        {...composerTaskDropTargetProps()}
        style={{ position: "fixed", left: 0, bottom: 0, width: 600, height: 160 }}
      />
    </>
  );
}

async function setup() {
  const moves: Array<{ ids: readonly string[]; target: string }> = [];
  const overStates: boolean[] = [];
  const drops: ComposerDragItem[][] = [];
  const screen = await render(
    <Harness
      onMove={(ids, target) => moves.push({ ids, target })}
      onDragOver={(active) => overStates.push(active)}
      onDropItems={(items) => drops.push([...items])}
    />,
  );
  const tab = (name: string) => page.getByRole("button", { name, exact: true });
  const composer = page.getByRole("form", { name: "Composer" });
  return { screen, moves, overStates, drops, tab, composer };
}

/** The copy of a dragged tab that follows the pointer out of the tab row. */
function tabCopy() {
  return document.querySelector<HTMLElement>('body > [data-active-tab][aria-hidden="true"]');
}

/** Presses the primary button on `from` and moves the real pointer onto `to`, still pressed. */
async function dragTo(from: Locator, to: Locator) {
  await from.hover();
  await commands.pointerDown();
  // Past the tab row's 6px activation distance, then onto the target in two steps. Forced: the
  // dragged tab covers its neighbours and the sorted tabs move.
  await from.hover({ position: { x: 4, y: 2 }, force: true });
  await to.hover({ position: { x: 10, y: 10 }, force: true });
  await to.hover({ position: { x: 20, y: 14 }, force: true });
}

describe("dragging a tab into the composer", () => {
  it("quotes the task and leaves the tab where it was", async () => {
    const { screen, moves, overStates, drops, tab, composer } = await setup();
    await using _screen = screen;

    await dragTo(tab("Ship the release notes"), composer);
    await vi.waitFor(() => expect(overStates.at(-1)).toBe(true));
    const copy = tabCopy();
    expect(copy?.textContent).toContain("Ship the release notes");
    expect(copy?.style.visibility).toBe("");
    const row = tab("Ship the release notes").element().getBoundingClientRect();
    expect(copy!.getBoundingClientRect().top).toBeGreaterThan(row.bottom);
    await commands.pointerUp();

    await vi.waitFor(() => expect(drops).toEqual([[quoted("task-1", "Ship the release notes")]]));
    expect(overStates.at(-1)).toBe(false);
    expect(tabCopy()).toBeNull();
    expect(moves).toEqual([]);
    await expect.element(tab("Ship the release notes")).toBeInTheDocument();
  });

  it("adds an artifact the same way", async () => {
    const { screen, moves, drops, tab, composer } = await setup();
    await using _screen = screen;

    await dragTo(tab("Weekly metrics"), composer);
    await commands.pointerUp();

    await vi.waitFor(() =>
      expect(drops).toEqual([[{ environmentId, artifactId: "metrics", title: "Weekly metrics" }]]),
    );
    expect(moves).toEqual([]);
  });

  it("still reorders inside the tab row", async () => {
    const { screen, moves, overStates, drops, tab } = await setup();
    await using _screen = screen;

    const from = tab("Ship the release notes");
    const target = tab("Fix the flaky upload");
    const left = () => target.element().getBoundingClientRect().left;
    const leftAtRest = left();
    await from.hover();
    await commands.pointerDown();
    await from.hover({ position: { x: 4, y: 2 }, force: true });
    // One jump to the middle: the target makes room as soon as it is over, so a second
    // hover would aim at its new place, next to Diff.
    await target.hover({ force: true });
    await vi.waitFor(() => expect(left()).toBeLessThan(leftAtRest));
    await commands.pointerUp();

    await vi.waitFor(() =>
      expect(moves).toEqual([{ ids: [FIRST_TASK.id], target: SECOND_TASK.id }]),
    );
    expect(drops).toEqual([]);
    expect(overStates).not.toContain(true);
  });

  it("ignores other tabs let go over the composer, and keeps their place", async () => {
    const { screen, moves, overStates, drops, tab, composer } = await setup();
    await using _screen = screen;

    await dragTo(tab("Diff"), composer);
    expect(tabCopy()).toBeNull();
    await commands.pointerUp();
    await dragTo(tab("Tasks"), composer);
    expect(tabCopy()).toBeNull();
    await commands.pointerUp();

    expect(drops).toEqual([]);
    expect(overStates).not.toContain(true);
    expect(moves).toEqual([]);
  });

  it("quotes every selected task's tab in tab order and skips the other selected tabs", async () => {
    const { screen, moves, drops, tab, composer } = await setup();
    await using _screen = screen;
    await tab("Fix the flaky upload").click({ modifiers: ["Shift"] });
    await expect
      .element(page.getByRole("button", { name: "Diff", exact: true }))
      .toHaveAttribute("aria-pressed", "true");

    await dragTo(tab("Fix the flaky upload"), composer);
    await commands.pointerUp();

    await vi.waitFor(() =>
      expect(drops).toEqual([
        [quoted("task-1", "Ship the release notes"), quoted("task-2", "Fix the flaky upload")],
      ]),
    );
    expect(moves).toEqual([]);
  });

  it("cancels on Escape", async () => {
    const { screen, moves, overStates, drops, tab, composer } = await setup();
    await using _screen = screen;

    await dragTo(tab("Ship the release notes"), composer);
    await vi.waitFor(() => expect(overStates.at(-1)).toBe(true));
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(overStates.at(-1)).toBe(false));
    expect(tabCopy()).toBeNull();
    await commands.pointerUp();

    expect(drops).toEqual([]);
    expect(moves).toEqual([]);
  });

  it("ends when the button is released before the drag has rendered", async () => {
    const { screen, overStates, drops, tab, composer } = await setup();
    await using _screen = screen;
    const element = tab("Ship the release notes").element();
    const { left, top } = element.getBoundingClientRect();
    const send = (type: string, x: number, buttons: number) =>
      element.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          isPrimary: true,
          clientX: left + x,
          clientY: top + 5,
          buttons,
        }),
      );

    // Sent in one task, as when the app is busy: React renders nothing in between.
    send("pointerdown", 5, 1);
    send("pointermove", 30, 1);
    send("pointerup", 30, 0);
    await composer.hover({ position: { x: 10, y: 10 } });
    await composer.hover({ position: { x: 20, y: 14 } });

    expect(tabCopy()).toBeNull();
    expect(overStates).not.toContain(true);
    expect(drops).toEqual([]);
  });
});
