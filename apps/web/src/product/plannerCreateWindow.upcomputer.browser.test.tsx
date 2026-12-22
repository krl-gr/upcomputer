import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "~/index.css";

import {
  PlannerContext,
  PlannerWindows,
  usePlannerWindows,
  windowStoreFor,
} from "@t3tools/tasks-web/planner";
import { render } from "../../test/render";

const windows = windowStoreFor("planner-create-window-test");

// A create window reads only the window store, the projects and the computer until Create is pressed.
const planner = {
  windows,
  environmentId: "environment-1",
  projects: [],
  projectById: new Map(),
} as never;

function Planner() {
  const open = usePlannerWindows(windows);
  return (
    <PlannerContext value={planner}>
      <button type="button" onClick={() => windows.openCreate()}>
        New task
      </button>
      <PlannerWindows
        windows={open}
        snapshot={{} as never}
        queueDate={null}
        defaultProjectId={null}
      />
    </PlannerContext>
  );
}

describe("planner create window", () => {
  it("puts typing right after New task into the new task's title", async () => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    // From `md` up a create window floats without a dialog's focus handling; below, a sheet focuses it.
    await page.viewport(1280, 800);
    await using _viewport = {
      [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
    };
    await using _screen = await render(<Planner />);
    using _windows = {
      [Symbol.dispose]: () => {
        for (const open of windows.getSnapshot()) windows.close(open.id);
      },
    };

    await userEvent.click(page.getByRole("button", { name: "New task" }));
    const title = page.getByRole("textbox", { name: "Task title" });
    await expect.element(title).toHaveFocus();
    // A space with focus still on the button would press it and open a second window.
    await userEvent.keyboard("Buy groceries");
    await expect.element(title).toHaveValue("Buy groceries");
    expect(windows.getSnapshot()).toHaveLength(1);
  });
});
