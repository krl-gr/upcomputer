import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProjectScript } from "@t3tools/contracts/project";
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";

import {
  EMPTY_PROJECT_SCRIPT_INPUT,
  ProjectScriptEditorDialog,
} from "../components/projectScriptEditor";
import { ProjectActionsList } from "../components/settings/ProjectActionsList";

const setupScript: ProjectScript = {
  id: "install",
  name: "Install",
  command: "pnpm install",
  icon: "build",
  runOnWorktreeCreate: true,
  runOnSettle: true,
  previewUrl: "http://localhost:5173",
  autoOpenPreview: true,
};

describe("worktree setup actions without the terminal", () => {
  it("shows only the name, command and wait for the setup action", async () => {
    await using _screen = await render(
      <ProjectScriptEditorDialog
        environmentId={EnvironmentId.make("test")}
        request={{
          scriptId: setupScript.id,
          initial: {
            ...EMPTY_PROJECT_SCRIPT_INPUT,
            name: setupScript.name,
            command: setupScript.command,
            icon: "build",
            runOnWorktreeCreate: true,
            runOnSettle: true,
            keybinding: "mod+i",
            previewUrl: "http://localhost:5173",
            autoOpenPreview: true,
          },
        }}
        scripts={[setupScript]}
        setupOnly
        onSubmit={() => new Promise(() => {})}
        onClose={() => undefined}
        onDelete={() => undefined}
      />,
    );

    await expect.element(page.getByRole("heading", { name: "Edit Setup Action" })).toBeVisible();
    await expect.element(page.getByLabelText("Command")).toBeVisible();
    await expect
      .element(page.getByText("Wait for it to finish before the agent starts"))
      .toBeVisible();
    const dialog = page.getByRole("dialog").element();
    const hiddenControls = [
      dialog.querySelector('[aria-label="Choose icon"]'),
      dialog.querySelector("#script-keybinding"),
      dialog.querySelector("#script-preview-url"),
      ...[...dialog.querySelectorAll("label")].filter((label) =>
        [
          "Run automatically on worktree creation",
          "Run in the thread's worktree when the thread settles",
          "Stop this action when the thread settles",
          "Open preview automatically when this action runs",
        ].includes(label.textContent ?? ""),
      ),
    ];
    expect(hiddenControls).toHaveLength(7);
    for (const control of hiddenControls) {
      expect(control?.checkVisibility()).toBe(false);
    }
  });

  it("lists the setup action without its icon, badges or shortcut", async () => {
    await using screen = await render(
      <ProjectActionsList
        scripts={[setupScript]}
        keybindings={DEFAULT_RESOLVED_KEYBINDINGS}
        disabled={false}
        setupOnly
        onEdit={() => undefined}
      />,
    );
    await expect.element(page.getByText("Install")).toBeVisible();
    expect(screen.container.querySelector("svg.lucide-hammer")).toBeNull();
    expect(screen.container.textContent).not.toContain("setup");
    expect(screen.container.textContent).not.toContain("on settle");
    expect(screen.container.textContent).not.toContain("preview");
  });

  it("says when no setup action is configured", async () => {
    await using _screen = await render(
      <ProjectActionsList
        scripts={[]}
        keybindings={DEFAULT_RESOLVED_KEYBINDINGS}
        disabled={false}
        setupOnly
        onEdit={() => undefined}
      />,
    );
    await expect.element(page.getByText("No setup action configured.")).toBeVisible();
  });
});
