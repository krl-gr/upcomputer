import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../../test/render";
import { __setClientSettingsForTests, getClientSettings } from "../../hooks/useSettings";
import { setPullRequestsOptedIn } from "../../pullRequestsSetting/pullRequestsOptIn";
import { SidebarNavigationSettings } from "./SidebarNavigationSettings";

const STORAGE_KEY = "t3code:hidden-navigation-entries:v1";

function withCleanHiddenEntries(optedIn = true): Disposable {
  localStorage.removeItem(STORAGE_KEY);
  // UpComputer: pull requests and issues are opt-in, and their switches show only once they are on.
  const previous = getClientSettings();
  __setClientSettingsForTests({ ...previous, issuesEnabled: optedIn });
  setPullRequestsOptedIn(optedIn);
  return {
    [Symbol.dispose]() {
      setPullRequestsOptedIn(false);
      __setClientSettingsForTests(previous);
      localStorage.removeItem(STORAGE_KEY);
    },
  };
}

describe("SidebarNavigationSettings", () => {
  it("toggles entries from the menu and resets hidden entries", async () => {
    using _cleanup = withCleanHiddenEntries();
    await page.viewport(900, 600);
    await using screen = await render(<SidebarNavigationSettings />);

    const trigger = screen.getByRole("button", {
      name: "Navigation entries: Pull requests, Issues, Usage",
    });
    await expect.element(trigger).toBeVisible();
    await userEvent.click(trigger);

    const issuesItem = page.getByRole("menuitemcheckbox", { name: "Issues" });
    await expect.element(issuesItem).toHaveAttribute("aria-checked", "true");
    await userEvent.click(issuesItem);
    await expect.element(issuesItem).toHaveAttribute("aria-checked", "false");

    await expect
      .element(screen.getByRole("button", { name: "Navigation entries: Pull requests, Usage" }))
      .toBeVisible();

    await userEvent.keyboard("{Escape}");
    const resetButton = screen.getByRole("button", { name: "Show all navigation entries" });
    await expect.element(resetButton).toBeVisible();
    await userEvent.click(resetButton);

    await expect
      .element(
        screen.getByRole("button", { name: "Navigation entries: Pull requests, Issues, Usage" }),
      )
      .toBeVisible();
    await expect.element(resetButton).not.toBeInTheDocument();
  });

  it("leaves out the switches of hidden pull requests and issues", async () => {
    using _cleanup = withCleanHiddenEntries(false);
    await page.viewport(900, 600);
    await using screen = await render(<SidebarNavigationSettings />);

    const trigger = screen.getByRole("button", { name: "Navigation entries: Usage" });
    await expect.element(trigger).toBeVisible();
    await userEvent.click(trigger);
    await expect.element(page.getByRole("menuitemcheckbox", { name: "Usage" })).toBeVisible();
    await expect
      .element(page.getByRole("menuitemcheckbox", { name: "Issues" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("menuitemcheckbox", { name: "Pull requests" }))
      .not.toBeInTheDocument();
  });
});
