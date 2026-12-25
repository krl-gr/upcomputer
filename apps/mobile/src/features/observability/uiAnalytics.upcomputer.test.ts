import type { ClientTelemetryEvent } from "@t3tools/contracts/server";
import { describe, expect, it } from "vite-plus/test";

import {
  appViewForRoute,
  createUiTapReporter,
  focusedRoute,
  installUncaughtErrorTelemetry,
} from "./uiAnalytics";

type UiClickEvent = Extract<ClientTelemetryEvent, { event: "ui.click" }>;

describe("appViewForRoute", () => {
  it("names Home by the workspace tab it shows", () => {
    expect(appViewForRoute({ name: "Home" }, "threads")).toBe("home");
    expect(appViewForRoute({ name: "Home" }, "tasks")).toBe("tasks");
    expect(appViewForRoute({ name: "Home" }, "pullRequests")).toBe("pull_requests");
    expect(appViewForRoute({ name: "Home" }, "notifications")).toBe("notifications");
    expect(appViewForRoute(undefined, "more")).toBe("more");
  });

  it("maps screens to desktop's views where they match and to phone views otherwise", () => {
    const cases = {
      Thread: "threads",
      ThreadQueue: "threads",
      NewTaskProject: "new_thread",
      NewTaskBranch: "new_thread",
      AddProjectLocal: "projects",
      Task: "tasks",
      TaskCreate: "tasks",
      Automation: "automations",
      Workers: "agents",
      BotSettings: "bots",
      Settings: "settings",
      SettingsIssueTracker: "settings",
      SettingsUsage: "usage",
      PullRequestFiles: "pull_requests",
      IssueEdit: "issues",
      WorkflowRun: "workflows",
      Welcome: "onboarding",
      ConnectionsNew: "connections",
      ThreadTerminal: "thread_terminal",
      ThreadFile: "thread_files",
      GitCommit: "thread_git",
      ThreadBrowserPreview: "thread_preview",
      ThreadReviewComment: "thread_review",
      ThreadSettingsModels: "model_picker",
      AndroidUpdate: "settings",
      NotFound: "other",
    } as const;
    for (const [name, view] of Object.entries(cases)) {
      expect([name, appViewForRoute({ name }, "threads")]).toEqual([name, view]);
    }
  });

  it("reads only the route's shape, so a draft thread is a new thread whatever its params hold", () => {
    expect(
      appViewForRoute(
        { name: "Thread", params: { draft: { title: "Fix ACME login" } } },
        "threads",
      ),
    ).toBe("new_thread");
    expect(
      appViewForRoute({ name: "Thread", params: { threadId: "acme-secret-thread" } }, "threads"),
    ).toBe("threads");
  });

  it("follows the focused route into nested navigators", () => {
    expect(
      focusedRoute({
        index: 1,
        routes: [
          { name: "Home" },
          { name: "Settings", state: { index: 0, routes: [{ name: "SettingsAbout" }] } },
        ],
      })?.name,
    ).toBe("SettingsAbout");
  });
});

function tapSetup() {
  let now = 0;
  const sent: UiClickEvent[] = [];
  const reporter = createUiTapReporter({ view: () => "threads", now: () => now });
  reporter.setSender((event) => sent.push(event));
  return {
    sent,
    reporter,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("createUiTapReporter", () => {
  it("sends only the view, the role and a code-shaped track name", () => {
    const { sent, reporter } = tapSetup();
    reporter.report("button", "composer.send");
    reporter.report("menuitem", undefined);
    reporter.report("button", "Fix ACME login");
    reporter.report("tab", "/Users/jane/acme");

    expect(sent).toEqual([
      { event: "ui.click", view: "threads", role: "button", target: "composer.send" },
      { event: "ui.click", view: "threads", role: "menuitem", target: "untracked" },
      { event: "ui.click", view: "threads", role: "button", target: "untracked" },
      { event: "ui.click", view: "threads", role: "tab", target: "untracked" },
    ]);
    expect(JSON.stringify(sent)).not.toMatch(/ACME|jane/);
  });

  it("folds a quick repeat of the same tap and caps a flood", () => {
    const { sent, reporter, advance } = tapSetup();
    reporter.report("button", "composer.send");
    advance(300);
    reporter.report("button", "composer.send");
    advance(1_000);
    reporter.report("button", "composer.send");
    expect(sent).toHaveLength(2);

    for (let index = 0; index < 100; index++) {
      advance(10);
      reporter.report("button", index % 2 === 0 ? "a" : "b");
    }
    expect(sent).toHaveLength(60);

    advance(60_000);
    reporter.report("button", "composer.send");
    expect(sent).toHaveLength(61);
  });

  it("drops taps while no computer is connected instead of holding them", () => {
    const { sent, reporter } = tapSetup();
    reporter.setSender(null);
    reporter.report("button", "composer.send");
    const later: UiClickEvent[] = [];
    reporter.setSender((event) => later.push(event));

    expect(sent).toEqual([]);
    expect(later).toEqual([]);
  });
});

describe("installUncaughtErrorTelemetry", () => {
  it("reports an uncaught error and still hands it to the previous handler", () => {
    const reported: unknown[] = [];
    const handled: unknown[] = [];
    let handler = (error: unknown, _isFatal?: boolean) => {
      handled.push(error);
    };
    installUncaughtErrorTelemetry(
      {
        getGlobalHandler: () => handler,
        setGlobalHandler: (next) => {
          handler = next;
        },
      },
      {
        report: (error) => {
          reported.push(error);
          throw new Error("telemetry broke");
        },
      },
    );
    const error = new TypeError("boom");
    handler(error, true);

    expect(reported).toEqual([error]);
    expect(handled).toEqual([error]);
  });
});
