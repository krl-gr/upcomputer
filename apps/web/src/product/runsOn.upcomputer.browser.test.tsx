import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  AgentsView,
  TasksView,
  type AgentsViewProps,
  type TasksViewProps,
} from "@t3tools/tasks-web";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../test/render";

const ALL = { mode: "except", values: [] } as const;

// No connection here, so no link has a name: a linked computer reads "Another computer".
const HOME = EnvironmentId.make("environment-home");
const BOX = EnvironmentId.make("environment-box");

const MODEL = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
const PROJECT = {
  environmentId: HOME,
  id: ProjectId.make("project-1"),
  name: "upcomputer",
  workspaceRoot: "/repo",
  favicon: {
    environmentId: HOME,
    workspaceRoot: "/repo",
    title: "upcomputer",
    faviconPath: null,
    projectIcon: null,
  },
  groupKey: "upcomputer",
  pickId: ProjectId.make("project-1"),
  defaultModelSelection: MODEL,
} as AgentsViewProps["projects"][number];
const WORKER = {
  id: "worker-1",
  environmentId: HOME,
  projectId: PROJECT.id,
  projectName: PROJECT.name,
  name: "Android checks",
  enabled: true,
  startStatuses: ["To Do"],
  startTags: ["android"],
  startRunStatuses: [],
  archivedAt: null,
  runOn: null,
  config: {
    role: "Worker",
    instructions: "Check the app.",
    modelSelection: MODEL,
    runtimeMode: "full-access",
    interactionMode: "default",
    tools: [],
    skills: [],
  },
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
} as unknown as AgentsViewProps["agents"][number];
const TASK = {
  id: "task-1",
  rank: "0000000000000010",
  projectId: PROJECT.id,
  title: "Check the Android build",
  description: "",
  output: "Done.",
  status: "In Progress",
  priority: null,
  createdBy: "user",
  assigneeAgentRunId: null,
  sourceThreadId: null,
  sourceRunId: null,
  rootThreadId: null,
  parentTaskId: null,
  parentRunId: null,
  metadata: null,
  tags: [],
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
  archivedAt: null,
  notBefore: null,
  triggerChangedAt: "2026-12-20T00:00:00.000Z",
  audience: "agent",
  kind: "task",
  environmentId: HOME,
  projectName: PROJECT.name,
  runCounts: [],
  latestRunStatus: null,
} as unknown as TasksViewProps["tasks"][number];
const LOCAL_RUN = {
  id: "run-1",
  environmentId: HOME,
  taskId: TASK.id,
  agentId: WORKER.id,
  threadId: ThreadId.make("thread-here"),
  modelSelection: MODEL,
  status: "completed",
  startedAt: "2026-12-24T09:00:00.000Z",
  completedAt: "2026-12-24T09:10:00.000Z",
  triggerRunId: null,
  continuesRunId: null,
  remoteEnvironmentId: null,
  remoteThreadId: null,
};
const LINKED_RUN = {
  ...LOCAL_RUN,
  id: "run-2",
  threadId: ThreadId.make("thread-placeholder"),
  status: "running",
  startedAt: "2026-12-24T10:00:00.000Z",
  completedAt: null,
  remoteEnvironmentId: BOX as EnvironmentId | null,
  remoteThreadId: ThreadId.make("thread-there") as ThreadId | null,
};
type Run = typeof LINKED_RUN & { readonly remoteWaitingFor?: "approval" | "answer" };

function taskPage(runs: readonly unknown[], onOpenThread = vi.fn()) {
  const client = {
    tasks: {
      get: async () => TASK,
      subscribe: () => () => undefined,
      events: async () => ({ events: [] }),
    },
    agents: { searchRuns: async () => ({ runs }) },
  } as unknown as ReturnType<TasksViewProps["getClient"]>;
  return render(
    <div style={{ width: 960, height: 700 }} className="flex flex-col">
      <TasksView
        projects={[PROJECT]}
        tasks={[TASK]}
        statuses={["To Do", "In Progress"]}
        projectFilter={null}
        filters={{ status: ALL, lastRun: ALL, tags: ALL, archive: "active" }}
        onFiltersChange={() => undefined}
        hasMore={false}
        loadingMore={false}
        onLoadMore={() => undefined}
        agents={[WORKER]}
        runs={[]}
        providerEntriesByEnvironment={new Map()}
        status="ready"
        initialSelectedTaskKey={`${HOME}:${TASK.id}`}
        canMutateEnvironment={() => true}
        getClient={() => client}
        onReload={() => undefined}
        onNavigateBack={() => undefined}
        onOpenThread={onOpenThread}
      />
    </div>,
  );
}

function workerPage(worker: typeof WORKER, upsert = vi.fn(async () => worker)) {
  const client = {
    agents: { upsert, searchRuns: async () => ({ runs: [] }) },
    tasks: { subscribe: () => () => undefined },
  } as unknown as ReturnType<AgentsViewProps["getClient"]>;
  return render(
    <div style={{ width: 960, height: 700 }} className="flex flex-col">
      <AgentsView
        projects={[PROJECT]}
        agents={[worker]}
        tasks={[]}
        runs={[]}
        status="ready"
        initialSelectedAgentKey={`${HOME}:${worker.id}`}
        canMutateEnvironment={() => true}
        workflowVersion={2}
        providerCatalogByEnvironment={new Map()}
        getClient={() => client}
        onReload={() => undefined}
        onNavigateBack={() => undefined}
        onOpenTask={() => undefined}
        onOpenThread={() => undefined}
      />
    </div>,
  );
}

/** A Details row's whole text, or null while there is no such row. */
const rowText = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll("dl > div")]
    .map((row) => row.textContent ?? "")
    .find((text) => text.startsWith(label)) ?? null;

describe("a task whose newest run works on a linked computer", () => {
  it("names the computer once, in Details, and leaves the run row as any other", async () => {
    await using screen = await taskPage([LINKED_RUN, LOCAL_RUN]);
    await expect.poll(() => rowText(screen.container, "Runs on")).toBe("Runs onAnother computer");
    expect(screen.container.textContent!.split("Another computer")).toHaveLength(2);
    const rows = screen.getByRole("button", { name: /Android checks/ }).elements();
    expect(rows.map((row) => row.textContent!.replace(/\d.*$/, ""))).toEqual([
      expect.stringMatching(/^WorkingAndroid checks/),
      expect.stringMatching(/^CompletedAndroid checks/),
    ]);
    expect(rows.map((row) => row.className)).toEqual([rows[1]!.className, rows[1]!.className]);
  });

  it("shows no row once a newer run works here", async () => {
    const newer = { ...LOCAL_RUN, id: "run-3", startedAt: "2026-12-24T11:00:00.000Z" };
    await using screen = await taskPage([newer, LINKED_RUN]);
    await expect.element(screen.getByText("Working")).toBeVisible();
    expect(rowText(screen.container, "Runs on")).toBeNull();
  });

  it.each([
    ["approval", "Approval"],
    ["answer", "Awaiting Input"],
  ] as const)("a run that waits there for an %s says %s", async (remoteWaitingFor, label) => {
    const run: Run = { ...LINKED_RUN, remoteWaitingFor };
    await using screen = await taskPage([run]);
    await expect
      .element(screen.getByRole("button", { name: new RegExp(`^${label} Android checks`) }))
      .toBeVisible();
  });

  it("opens the run's chat there, read through the link", async () => {
    const onOpenThread = vi.fn();
    await using screen = await taskPage([LINKED_RUN], onOpenThread);
    await screen.getByRole("button", { name: /Android checks/ }).click();
    await expect
      .poll(() => screen.router!.state.location.pathname)
      .toBe(`/linked/${HOME}/${BOX}/thread-there`);
    expect(onOpenThread).not.toHaveBeenCalled();
  });

  it("has no chat to open before that computer confirmed the start", async () => {
    await using screen = await taskPage([{ ...LINKED_RUN, remoteThreadId: null }]);
    await expect.element(screen.getByRole("button", { name: /Android checks/ })).toBeDisabled();
  });
});

describe("the computer in a worker's settings", () => {
  it("is hidden while the worker runs here and no computer is linked", async () => {
    await using screen = await workerPage(WORKER);
    await expect.poll(() => rowText(screen.container, "Project")).not.toBeNull();
    expect(rowText(screen.container, "Runs on")).toBeNull();
  });

  it("shows for a worker on another computer, and saves a move back", async () => {
    const upsert = vi.fn(async () => WORKER);
    await using screen = await workerPage({ ...WORKER, runOn: BOX }, upsert);
    const picker = screen.getByRole("combobox", { name: "Computer the worker runs on" });
    await expect.element(picker).toHaveTextContent("Another computer");
    await picker.click();
    await page.getByRole("option", { name: "This computer" }).click();
    await expect
      .poll(() => upsert.mock.calls)
      .toEqual([[expect.objectContaining({ id: WORKER.id, runOn: null })]]);
  });

  it("is left out of other edits, so they cannot undo a move made elsewhere", async () => {
    const upsert = vi.fn(async () => WORKER);
    await using screen = await workerPage(WORKER, upsert);
    const name = screen.getByRole("textbox", { name: "Worker name" });
    await name.fill("Phone checks");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => upsert.mock.calls)
      .toEqual([[expect.objectContaining({ id: WORKER.id, name: "Phone checks" })]]);
    expect(upsert.mock.calls.flat()[0]).not.toHaveProperty("runOn");
  });
});
