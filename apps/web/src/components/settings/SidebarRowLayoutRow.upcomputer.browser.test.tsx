import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { DEFAULT_STORED_SIDEBAR_ROW_LAYOUT } from "@t3tools/shared/sidebarRowLayout";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { act, render } from "../../../test/render";
import { getClientSettings, updateClientSettings } from "../../hooks/useSettings";
import { setPullRequestsOptedIn } from "../../pullRequestsSetting/pullRequestsOptIn";
import { SidebarRowLayoutRow } from "./SidebarRowLayoutRow";

// Up.computer's flags: pull requests, Issues and Subagents stay off until the user turns them on.
vi.mock(import("../../product/productEntry"), async () => {
  const { composeExperimentalWebFeatures } = await import("../../product/WebProduct");
  const { UPCOMPUTER_PRODUCT_FLAGS, UPCOMPUTER_PRODUCT_SURFACES } =
    await import("@t3tools/shared/productFlags");
  return {
    WEB_PRODUCT: composeExperimentalWebFeatures([], {
      flags: UPCOMPUTER_PRODUCT_FLAGS,
      surfaces: UPCOMPUTER_PRODUCT_SURFACES,
    }),
  };
});

const lineKeys = (root: Element, line: string) =>
  [...root.querySelectorAll<HTMLElement>(`[data-layout-item-line=${line}]`)].map(
    (item) => item.dataset.layoutKey,
  );

describe("SidebarRowLayoutRow with pull requests, Issues and Subagents off", () => {
  it("starts the compact list from its one-line row", async () => {
    await page.viewport(1280, 900);
    await using screen = await render(<SidebarRowLayoutRow />);
    await userEvent.click(screen.getByRole("button", { name: "Customize" }));
    const dialog = page.getByRole("dialog", { name: "Sidebar thread rows" });
    await expect.element(dialog).toBeVisible();
    expect(lineKeys(dialog.element(), "top")).toEqual(["projectIcon", "title", "time"]);
    expect(lineKeys(dialog.element(), "bottom")).toEqual([]);
    expect(lineKeys(dialog.element(), "hidden")).toEqual([
      "projectName",
      "environment",
      "branch",
      "terminals",
      "agents",
    ]);
    await expect
      .element(
        dialog.getByText("A thread's status, such as Working or Done, shows before its title."),
      )
      .toBeVisible();
    expect(
      screen.getByRole("button", { name: "Reset sidebar thread rows to default" }).query(),
    ).toBeNull();
  });

  it("leaves their items out, keeps their saved place, and shows them once turned on", async () => {
    await page.viewport(1280, 900);
    await using _restore = {
      [Symbol.asyncDispose]: async () => {
        setPullRequestsOptedIn(false);
        await updateClientSettings({
          sidebarRowLayout: DEFAULT_CLIENT_SETTINGS.sidebarRowLayout,
          issuesEnabled: DEFAULT_CLIENT_SETTINGS.issuesEnabled,
          subagentsEnabled: DEFAULT_CLIENT_SETTINGS.subagentsEnabled,
        });
      },
    };
    // Upstream's card, saved: its bottom line holds the items of both features.
    await updateClientSettings({ sidebarRowLayout: { ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT } });
    await using screen = await render(<SidebarRowLayoutRow />);
    await userEvent.click(screen.getByRole("button", { name: "Customize" }));
    const dialog = page.getByRole("dialog", { name: "Sidebar thread rows" });
    await expect.element(dialog).toBeVisible();

    await expect.element(dialog.getByRole("button", { name: "Move Provider" })).toBeVisible();
    expect(dialog.getByRole("button", { name: "Move Pull request" }).query()).toBeNull();
    expect(dialog.getByRole("button", { name: "Move Linked issues" }).query()).toBeNull();
    expect(lineKeys(dialog.element(), "bottom")).toEqual([
      "environment",
      "spacer-1",
      "terminals",
      "agents",
    ]);

    await userEvent.dragAndDrop(
      dialog.getByRole("button", { name: "Move Provider" }),
      dialog.getByRole("button", { name: "Move Environment" }),
      { steps: 10 },
    );
    await expect
      .poll(() => lineKeys(dialog.element(), "bottom"))
      .toEqual(["agents", "environment", "spacer-1", "terminals"]);
    expect(getClientSettings().sidebarRowLayout.bottom).toEqual([
      "agents",
      "environment:wide",
      "spacer",
      "terminals",
      "subagents",
      "pullRequest",
      "issues",
    ]);

    await act(async () => {
      setPullRequestsOptedIn(true);
    });
    await expect.element(dialog.getByRole("button", { name: "Move Pull request" })).toBeVisible();
    expect(lineKeys(dialog.element(), "bottom")).toEqual([
      "agents",
      "environment",
      "spacer-1",
      "terminals",
      "pullRequest",
    ]);

    await act(async () => {
      await updateClientSettings({ issuesEnabled: true });
    });
    await expect.element(dialog.getByRole("button", { name: "Move Linked issues" })).toBeVisible();
    expect(lineKeys(dialog.element(), "bottom")).toEqual([
      "agents",
      "environment",
      "spacer-1",
      "terminals",
      "pullRequest",
      "issues",
    ]);

    await act(async () => {
      await updateClientSettings({ subagentsEnabled: true });
    });
    await expect
      .poll(() => lineKeys(dialog.element(), "bottom"))
      .toEqual([
        "agents",
        "environment",
        "spacer-1",
        "terminals",
        "subagents",
        "pullRequest",
        "issues",
      ]);
  });
});
