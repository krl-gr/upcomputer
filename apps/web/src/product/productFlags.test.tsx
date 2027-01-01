import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import {
  DEFAULT_RESOLVED_KEYBINDINGS,
  mergeWithDefaultKeybindings,
} from "@t3tools/shared/keybindings";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { RightPanelTabs } from "../components/RightPanelTabs";
import { createSearchHighlight } from "../components/sidebar/SidebarSearchResults";
import { SidebarThreadHeader } from "../components/sidebar/SidebarThreadHeader";
import { SidebarProvider } from "../components/ui/sidebar";
import { OwnerWindowContext } from "../lib/ownerWindow";
import {
  filterAvailableSettingsSearchItems,
  searchSettings,
  SETTINGS_SEARCH_ITEMS,
} from "../components/settings/settingsSearch";
import { mSource } from "gt-react";
import { areIssuesShown } from "../issuesSetting/issuesShown";
import { areSubagentsShown } from "../subagentsSetting/subagentsShown";
import { setPullRequestsOptedIn } from "../pullRequestsSetting/pullRequestsOptIn";
import {
  areReviewGuidesShown,
  isProductFeatureShown,
  isProductKeybindingShown,
  isProductSettingsSearchItemVisible,
  isPullRequestsSettingShown,
  productSurface,
  resolveProductThreadReferenceCopyTarget,
  withoutHiddenProductKeybindings,
} from "./productFlags";

// Unit tests see core with upstream's flags and surfaces; this file switches
// to the UpComputer product's per test.
const product = vi.hoisted(() => ({ hidden: false }));
vi.mock("./productEntry", async () => {
  const { composeExperimentalWebFeatures } = await import("./WebProduct");
  const {
    UPCOMPUTER_PRODUCT_FLAGS,
    UPCOMPUTER_PRODUCT_SURFACES,
    UPSTREAM_PRODUCT_FLAGS,
    UPSTREAM_PRODUCT_SURFACES,
  } = await import("@t3tools/shared/productFlags");
  return {
    WEB_PRODUCT: {
      ...composeExperimentalWebFeatures([]),
      get flags() {
        return product.hidden ? UPCOMPUTER_PRODUCT_FLAGS : UPSTREAM_PRODUCT_FLAGS;
      },
      get surfaces() {
        return product.hidden ? UPCOMPUTER_PRODUCT_SURFACES : UPSTREAM_PRODUCT_SURFACES;
      },
    },
  };
});

afterEach(() => {
  product.hidden = false;
  setPullRequestsOptedIn(false);
});

function renderLauncher() {
  // Static markup runs no effects; the launcher only keeps its owner window for key handling.
  return renderToStaticMarkup(
    <OwnerWindowContext value={{} as Window}>
      <RightPanelTabs
        mode="inline"
        keybindings={DEFAULT_RESOLVED_KEYBINDINGS}
        getShortcutContext={() => ({
          terminalFocus: false,
          terminalOpen: false,
          previewFocus: false,
          previewOpen: false,
          isWeb: true,
          isDesktop: false,
        })}
        surfaces={[]}
        environmentId={null}
        activeSurfaceId={null}
        pendingSurfaceIds={new Set()}
        previewSessions={{}}
        desktopByTabId={{}}
        terminalLabelsById={new Map()}
        onActivate={() => undefined}
        onCloseSurface={() => undefined}
        onCloseOtherSurfaces={() => undefined}
        onCloseSurfacesToRight={() => undefined}
        onCloseAllSurfaces={() => undefined}
        onCloseSelectedSurfaces={() => undefined}
        onCopyFilePath={() => undefined}
        onAddBrowser={() => undefined}
        onAddBrowserInProfile={() => undefined}
        onAddTerminal={() => undefined}
        onAddPullRequest={() => undefined}
        onAddPullRequests={() => undefined}
        onAddDiff={() => undefined}
        onAddFiles={() => undefined}
        onAddDevice={() => undefined}
        browserAvailable
        terminalAvailable
        diffAvailable
        filesAvailable
        pullRequestAvailable
        pullRequestsAvailable
        deviceAvailable
      >
        <div>content</div>
      </RightPanelTabs>
    </OwnerWindowContext>,
  );
}

const HIDDEN_SURFACES = [">Pull request<", ">Linked items<"];
const KEPT_SURFACES = [">Browser<", ">Terminal<", ">Files<", ">Diff<", ">Device<"];

describe("hidden upstream features in the web app", () => {
  it("keeps every upstream entry point with upstream's flags", () => {
    expect(isProductFeatureShown("terminal")).toBe(true);
    const html = renderLauncher();
    for (const label of [...HIDDEN_SURFACES, ...KEPT_SURFACES]) expect(html).toContain(label);
    expect(withoutHiddenProductKeybindings(DEFAULT_RESOLVED_KEYBINDINGS)).toEqual(
      DEFAULT_RESOLVED_KEYBINDINGS,
    );
  });

  it("leaves the pull request surfaces out of the right-panel launcher", () => {
    product.hidden = true;
    const html = renderLauncher();
    for (const label of HIDDEN_SURFACES) expect(html).not.toContain(label);
    for (const label of KEPT_SURFACES) expect(html).toContain(label);
  });

  it("drops the hidden features' default shortcuts", () => {
    product.hidden = true;
    const commands = withoutHiddenProductKeybindings(mergeWithDefaultKeybindings([])).map(
      (binding) => binding.command,
    );
    for (const command of ["terminal.toggle", "pullRequest.copyNumber"]) {
      expect(commands).not.toContain(command);
    }
    expect(commands).not.toContain("thread.settle");
    expect(commands).toEqual(expect.arrayContaining(["rightPanel.toggle", "thread.copyReference"]));
    expect(isProductKeybindingShown("script.dev.run")).toBe(false);
  });

  it("drops the hidden features' settings from settings search", () => {
    const all = filterAvailableSettingsSearchItems({
      hasCloudPublicConfig: true,
      hasEnvironment: true,
      hasProviderSettingsEnvironment: true,
      canManageLocalBackend: true,
      isWslSettingsRowVisible: true,
      hasThreadAutoSettlement: true,
    });
    product.hidden = true;
    const hidden = all
      .filter((item) => !isProductSettingsSearchItemVisible(item))
      .map((item) => item.id);
    // Every id the flags name must still exist upstream, so a renamed row fails here.
    expect(hidden).toEqual(
      expect.arrayContaining([
        "pull-request-merge-method",
        "pull-request-routing",
        "auto-settle-inactive-threads",
        "auto-settle-merged-threads",
        "days-before-auto-settle",
        "keybinding-terminal.toggle",
        "keybinding-pullRequest.copyNumber",
        "keybinding-thread.settle",
        "remove-agent-credits-on-merge",
        "review-guides",
        "review-guide-model",
        "review-guide-instructions",
        "pull-request-links-open-in-app",
        "keep-threads-with-pull-requests",
        "composer-context",
        "telemetry",
      ]),
    );
    expect(hidden.filter((id) => !id.startsWith("keybinding-"))).toHaveLength(13);
    expect(all.find((item) => item.id === "code-font")).toBeDefined();
    expect(isProductSettingsSearchItemVisible({ id: "code-font" })).toBe(true);
  });

  it("finds no pull request settings when searching for pull while pull requests are hidden", () => {
    const all = filterAvailableSettingsSearchItems({
      hasCloudPublicConfig: true,
      hasEnvironment: true,
      hasProviderSettingsEnvironment: true,
      canManageLocalBackend: true,
      isWslSettingsRowVisible: true,
      hasThreadAutoSettlement: true,
    });
    const search = (query: string) =>
      searchSettings(query, all.filter(isProductSettingsSearchItemVisible)).map((item) => ({
        id: item.id,
        title: item.title,
      }));
    const upstreamResults = search("pull").map((item) => item.id);
    expect(upstreamResults).toEqual(
      expect.arrayContaining([
        "default-diff-file-state",
        "thread-details-items",
        "boring-sidebar-multiline",
        "follow-change-request-templates",
      ]),
    );
    // Upstream names it after the right panel, not pull requests.
    expect(
      search("copy link").find((item) => item.id === "keybinding-thread.copyReference")?.title,
    ).toBe("Copy Link: Right Panel or Thread");

    expect(search("pr titles").map((item) => item.id)).toContain("source-control-writer-model");

    product.hidden = true;
    // Automatically pull is git pull; commit writing and PR templates are git text, not PR screens.
    // The one pull request row left is the switch that turns them on. The writer model matches
    // its "Commits & pull requests" section heading.
    expect(search("pull")).toEqual([
      { id: "pull-requests-page", title: "Pull requests" },
      { id: "automatic-pull", title: "Automatically pull" },
      { id: "source-control-writing-style", title: "Commit and pull request writing" },
      { id: "follow-change-request-templates", title: "Follow pull request templates" },
      { id: "fold-background-updates", title: "Fold background updates" },
      { id: "source-control-writer-model", title: "Source control writer model" },
    ]);
    expect(search("copy thread link")).toEqual([
      { id: "keybinding-thread.copyReference", title: "Copy Thread Link" },
    ]);
    expect(search("pull request templates").map((item) => item.id)).toEqual([
      "follow-change-request-templates",
    ]);
    expect(search("pr titles").map((item) => item.id)).not.toContain("source-control-writer-model");
    expect(search("commit titles").map((item) => item.id)).toContain("source-control-writer-model");
  });

  it("copies the thread link, not an agent-linked PR, while pull requests are hidden", () => {
    const copyTarget = () =>
      resolveProductThreadReferenceCopyTarget({
        threadRef: { environmentId: EnvironmentId.make("env-1"), threadId: ThreadId.make("t-1") },
        title: "Fix the login flow",
        openPanelPullRequestUrl: undefined,
        pullRequests: [],
        linkedPullRequestUrl: "https://github.com/acme/app/pull/7",
      });
    expect(copyTarget()?.kind).toBe("pull-request");
    product.hidden = true;
    expect(copyTarget()).toMatchObject({ kind: "thread", successTitle: "Thread copied" });
  });

  it("finds Thread list in settings search only where the product offers it", () => {
    expect(isProductSettingsSearchItemVisible({ id: "thread-list" })).toBe(false);
    product.hidden = true;
    expect(isProductSettingsSearchItemVisible({ id: "thread-list" })).toBe(true);
  });

  it("shows Issues upstream, and in Up.computer only once the user turns them on", () => {
    expect(areIssuesShown(DEFAULT_CLIENT_SETTINGS)).toBe(true);
    expect(isProductSettingsSearchItemVisible({ id: "issues-page" })).toBe(false);
    product.hidden = true;
    expect(DEFAULT_CLIENT_SETTINGS.issuesEnabled).toBe(false);
    expect(areIssuesShown(DEFAULT_CLIENT_SETTINGS)).toBe(false);
    expect(areIssuesShown({ ...DEFAULT_CLIENT_SETTINGS, issuesEnabled: true })).toBe(true);
    expect(isProductSettingsSearchItemVisible({ id: "issues-page" })).toBe(true);
  });

  it("shows the Subagents UI upstream, and in Up.computer only once the user turns it on", () => {
    const titles = (query: string) =>
      searchSettings(query, SETTINGS_SEARCH_ITEMS.filter(isProductSettingsSearchItemVisible)).map(
        (item) => mSource(item.title),
      );
    expect(areSubagentsShown(DEFAULT_CLIENT_SETTINGS)).toBe(true);
    expect(isProductSettingsSearchItemVisible({ id: "subagents-ui" })).toBe(false);
    expect(titles("open side chats")).toContain("Open subagents and side chats in");

    product.hidden = true;
    expect(DEFAULT_CLIENT_SETTINGS.subagentsEnabled).toBe(false);
    expect(areSubagentsShown(DEFAULT_CLIENT_SETTINGS)).toBe(false);
    expect(areSubagentsShown({ ...DEFAULT_CLIENT_SETTINGS, subagentsEnabled: true })).toBe(true);
    expect(isProductSettingsSearchItemVisible({ id: "subagents-ui" })).toBe(true);
    // Only the switch itself still names subagents where they are off.
    expect(titles("subagents panel")).toEqual(["Subagents"]);
    expect(titles("open side chats")).toContain("Open side chats in");
    expect(titles("proactively")).toContain("Open the changes panel proactively");
  });

  it("brings pull requests back in Up.computer once the user turns them on, without review guides", () => {
    expect(isPullRequestsSettingShown()).toBe(false);
    expect(isProductSettingsSearchItemVisible({ id: "pull-requests-page" })).toBe(false);
    expect(areReviewGuidesShown()).toBe(true);
    product.hidden = true;
    expect(isPullRequestsSettingShown()).toBe(true);
    expect(isProductFeatureShown("pullRequests")).toBe(false);

    setPullRequestsOptedIn(true);
    expect(isProductFeatureShown("pullRequests")).toBe(true);
    expect(isPullRequestsSettingShown()).toBe(true);
    const html = renderLauncher();
    for (const label of HIDDEN_SURFACES) expect(html).toContain(label);
    const commands = withoutHiddenProductKeybindings(mergeWithDefaultKeybindings([])).map(
      (binding) => binding.command,
    );
    expect(commands).toContain("pullRequest.copyNumber");
    expect(commands).not.toContain("terminal.toggle");
    for (const id of ["pull-request-merge-method", "pull-request-links-open-in-app"]) {
      expect(isProductSettingsSearchItemVisible({ id })).toBe(true);
    }
    // The server writes no review guides here, and settlement stays hidden on its own flag.
    expect(areReviewGuidesShown()).toBe(false);
    for (const id of ["review-guides", "review-guide-model", "auto-settle-merged-threads"]) {
      expect(isProductSettingsSearchItemVisible({ id })).toBe(false);
    }
  });

  it("offers Compact composer only with the UpComputer composer", () => {
    expect(isProductSettingsSearchItemVisible({ id: "composer-compact" })).toBe(false);
    product.hidden = true;
    expect(isProductSettingsSearchItemVisible({ id: "composer-compact" })).toBe(true);
  });
});

function renderSidebarHeader() {
  return renderToStaticMarkup(
    <SidebarProvider>
      <SidebarThreadHeader
        hasProjects
        projectScope={<span>project-scope-menu</span>}
        onNewThread={() => undefined}
        newThreadDisabled={false}
        newThreadShortcutLabel={null}
        newThreadInProjectShortcutLabel={null}
        showNewThreadInProjectHint={false}
        searchInputRef={{ current: null }}
        searchQuery=""
        onSearchQueryChange={() => undefined}
        onSearchFocus={() => undefined}
        onSearchKeyDown={() => undefined}
        isSearching={false}
        searchResultKeys={[]}
        searchHighlight={createSearchHighlight()}
        onClearSearch={() => undefined}
      />
    </SidebarProvider>,
  );
}

describe("replaceable surfaces in the web app", () => {
  it("keeps upstream's search row buttons with upstream's surfaces", () => {
    expect(productSurface("sidebarProjects")).toBe("upstream");
    const html = renderSidebarHeader();
    // Upstream's Add project lives in the project scope menu.
    expect(html).toContain("project-scope-menu");
    expect(html).toContain('aria-label="New thread"');
  });

  it("leaves only search in the row for the UpComputer sidebar sections", () => {
    product.hidden = true;
    expect(productSurface("sidebarProjects")).toBe("upcomputer");
    const html = renderSidebarHeader();
    expect(html).toContain('aria-label="Search threads"');
    expect(html).not.toContain("project-scope-menu");
    expect(html).not.toContain('aria-label="Add project"');
    expect(html).not.toContain('aria-label="New thread"');
  });
});
