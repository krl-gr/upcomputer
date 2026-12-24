import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { TaskStatusGroup } from "@t3tools/tasks-client/taskStatusGroups";
import { act, Children, createElement, isValidElement, type ReactNode } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../../../../apps/web/src/rightPanelStore.ts";
import { useOpenTaskGroup } from "./OpenTaskGroup.tsx";

const environmentId = EnvironmentId.make("environment-1");
const panel = { environmentId, threadId: ThreadId.make("open-task-group-chat") };

const group = (
  loaded: number,
  count = loaded,
): TaskStatusGroup<{
  readonly environmentId: EnvironmentId;
  readonly id: string;
  readonly title: string;
}> => ({
  key: "to-do",
  title: "To Do",
  count,
  open: true,
  tasks: Array.from({ length: loaded }, (_, index) => ({
    environmentId,
    id: `task-${index}`,
    title: `Task ${index}`,
  })),
});

const openTabs = () =>
  selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, panel).surfaces.length;

/** The element in a dialog that has not been rendered, found by a data attribute. */
function findByData(node: ReactNode, attribute: string): { onClick: () => void } | undefined {
  if (!isValidElement<Record<string, unknown>>(node)) return undefined;
  if (attribute in node.props) return node.props as unknown as { onClick: () => void };
  for (const child of Children.toArray(node.props.children as ReactNode)) {
    const found = findByData(child, attribute);
    if (found) return found;
  }
  return undefined;
}

let renderer: ReactTestRenderer | undefined;
let hook: ReturnType<typeof useOpenTaskGroup>;

function Harness(props: { readonly onHook: (opened: typeof hook) => void }) {
  props.onHook(useOpenTaskGroup(panel));
  return null;
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await act(async () => {
    renderer = create(
      createElement(Harness, {
        onHook: (opened) => {
          hook = opened;
        },
      }),
    );
  });
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  useRightPanelStore.getState().closeAllSurfaces(panel);
  vi.unstubAllGlobals();
});

const isAsking = () => isValidElement<{ open: boolean }>(hook.dialog) && hook.dialog.props.open;

describe("Open all on a status group", () => {
  it("opens a group of ten at once", async () => {
    await act(async () => hook.openGroup(group(10)));
    expect(isAsking()).toBe(false);
    expect(openTabs()).toBe(10);
  });

  it("asks first above ten, and opens nothing until confirmed", async () => {
    await act(async () => hook.openGroup(group(11)));
    expect(isAsking()).toBe(true);
    expect(openTabs()).toBe(0);

    await act(async () => findByData(hook.dialog, "data-task-open-all-confirm")?.onClick());
    expect(isAsking()).toBe(false);
    expect(openTabs()).toBe(11);
  });

  it("asks for a group whose list has not loaded all its tasks, and opens the loaded ones", async () => {
    await act(async () => hook.openGroup(group(8, 30)));
    expect(isAsking()).toBe(true);

    await act(async () => findByData(hook.dialog, "data-task-open-all-confirm")?.onClick());
    expect(openTabs()).toBe(8);
  });
});
