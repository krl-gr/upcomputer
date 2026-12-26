import { serverUpdateStateAtom } from "@t3tools/client-runtime/state/server";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { selectSidebarComputer } from "~/sidebarComputers/sidebarComputerSelection";
import { reportComputer, saveOfflineComputer, type FakeProcess } from "../../test/fakeComputer";
import {
  answerRpc,
  CLAUDE_PROVIDER,
  CODEX_PROVIDER,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";

// The whole app on the in-process environment of test/fakeEnvironment.ts: the page and the
// sidebar's Computers section follow each other through the route and the stored pick.
// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer; the app has no other seam for it
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const MODEL = { instanceId: ProviderInstanceId.make("claudeAgent"), model: "claude-opus-4-6" };
const workingChat = (id: string, title: string, model = MODEL) => ({
  ...threadWithHistory(id, 1, model),
  title,
  shell: { status: "running" as const },
});
const TESTS = workingChat("chat-tests", "Fix flaky tests");
const DOCS = workingChat("chat-docs", "Write the docs");
const PAGE_PATH = `/computer?id=${ENVIRONMENT_ID}`;

const claudeOf = (chat: typeof TESTS, pid: number, cpu: number): FakeProcess => ({
  pid,
  name: "claude",
  cpu,
  agent: { agent: "claude", threadId: chat.id },
});

const WORK_ACCOUNT = { ...CLAUDE_PROVIDER, instanceId: "claude_work" };
const REVIEW = workingChat("chat-review", "Review the change", {
  ...MODEL,
  instanceId: ProviderInstanceId.make("claude_work"),
});

function installComputer(processes: ReadonlyArray<FakeProcess>, chats = [TESTS, DOCS]) {
  const stack = new DisposableStack();
  stack.use(
    installFakeEnvironment(chats, {
      providers: [CLAUDE_PROVIDER, WORK_ACCOUNT, CODEX_PROVIDER],
      label: "Studio",
      capabilities: { threadForceStop: true },
    }),
  );
  const { report } = stack.use(reportComputer(processes));
  return { report, [Symbol.dispose]: () => stack.dispose() };
}

const card = (name: string) => page.getByRole("region", { name });
const row = (name: string) =>
  card("Running now").getByRole("button", { name: new RegExp(`^${name}`) });
const top = (name: string) => card(name).element().getBoundingClientRect().top;
const sidebarRow = (id: string) => document.querySelector(`[data-computer="${id}"]`)!;

it("says Online under the name, and stacks the chats under the load when narrow", async () => {
  await page.viewport(1440, 1000);
  using _computer = installComputer([claudeOf(TESTS, 200, 160)]);
  await using _app = await openApp(PAGE_PATH);

  await expect.element(row("Fix flaky tests")).toBeVisible();
  const name = page.getByRole("heading", { level: 1, name: "Studio" }).element();
  const status = document.querySelector("[data-computer-page-status='online']")!;
  expect(status.textContent).toBe("Online");
  expect(status.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    name.getBoundingClientRect().bottom,
  );
  expect(top("Running now")).toBe(top("CPU"));

  await page.viewport(860, 1000);
  await vi.waitFor(() => expect(top("Running now")).toBeGreaterThan(top("CPU")));
  const order = ["CPU", "Running now", "Last 15 minutes", "Disk", "Providers", "This computer"];
  const tops = order.map(top);
  expect(tops).toEqual(tops.toSorted((left, right) => left - right));
});

it("groups the chats an older computer cannot tell apart, those of every account", async () => {
  await page.viewport(1440, 1000);
  using _computer = installComputer(
    [
      { pid: 200, name: "claude", cpu: 100 },
      { pid: 210, name: "claude", cpu: 60 },
    ],
    [TESTS, DOCS, REVIEW],
  );
  await using app = await openApp(PAGE_PATH);

  await row("Claude Shared by 3 chats").click();
  await card("Running now").getByRole("button", { name: "Write the docs" }).click();
  await vi.waitFor(() =>
    expect(app.router.state.location.pathname).toBe(`/${ENVIRONMENT_ID}/${DOCS.id}`),
  );
});

it("opens a chat's processes in place, and stops them only once confirmed", async () => {
  await page.viewport(1440, 1000);
  const asked: Array<unknown> = [];
  using _computer = installComputer([claudeOf(TESTS, 200, 160), claudeOf(DOCS, 210, 40)]);
  using _forceStop = answerRpc(ORCHESTRATION_V2_WS_METHODS.forceStopThread, (input) => {
    asked.push(input);
    return Effect.succeed({ outcome: "killed", sharedWithThreadIds: [] });
  });
  using _signal = answerRpc(
    WS_METHODS.serverSignalProcess,
    (input: { readonly pid: number; readonly signal: string }) => {
      asked.push(input);
      return Effect.succeed({ ...input, signaled: true, message: Option.none() });
    },
  );
  await using _app = await openApp(PAGE_PATH);

  await expect.element(row("Fix flaky tests")).toBeVisible();
  const before = ["CPU", "Last 15 minutes", "Disk"].map(top);
  await row("Fix flaky tests").click();
  await expect.element(page.getByRole("button", { name: "Force stop" })).toBeVisible();
  expect(["CPU", "Last 15 minutes", "Disk"].map(top)).toEqual(before);

  const dialog = page.getByRole("alertdialog");
  await page.getByRole("button", { name: "Force stop" }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Force stop" }).click();
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await vi.waitFor(() => expect(asked).toEqual([{ threadId: TESTS.id }]));

  // Quit asks the process itself, which may ignore it, so Force quit stays.
  await userEvent.hover(card("Running now").getByText("claude", { exact: true }).first());
  await page.getByRole("button", { name: "Quit", exact: true }).click();
  await vi.waitFor(() =>
    expect(asked[1]).toEqual({ pid: 200, startTimeMs: 200, signal: "SIGINT" }),
  );
  await page.getByRole("button", { name: "Force quit" }).click();
  expect(asked).toHaveLength(2);
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await vi.waitFor(() =>
    expect(asked[2]).toEqual({ pid: 200, startTimeMs: 200, signal: "SIGKILL" }),
  );
});

it("sorts by load again once an opened chat has ended", async () => {
  await page.viewport(1440, 1000);
  using computer = installComputer([claudeOf(TESTS, 200, 160), claudeOf(DOCS, 210, 40)]);
  await using _app = await openApp(PAGE_PATH);
  const order = () =>
    [...document.querySelectorAll("[data-computer-workload^='thread:']")].map((element) =>
      element.getAttribute("data-computer-workload")!.slice("thread:".length),
    );

  await row("Fix flaky tests").click();
  // Off the list, so only the open row holds the order.
  await userEvent.hover(page.getByRole("heading", { level: 1, name: "Studio" }));
  computer.report([claudeOf(TESTS, 200, 40), claudeOf(DOCS, 210, 320)]);
  await expect.element(row("Write the docs")).toMatchTextContent("20%");
  expect(order()).toEqual([TESTS.id, DOCS.id]);

  computer.report([claudeOf(DOCS, 210, 320)]);
  await vi.waitFor(() => expect(order()).toEqual([DOCS.id]));
  computer.report([claudeOf(DOCS, 210, 40), claudeOf(TESTS, 220, 320)]);
  await vi.waitFor(() => expect(order()).toEqual([TESTS.id, DOCS.id]));
  await expect.element(row("Fix flaky tests")).toHaveAttribute("aria-expanded", "false");
});

it("does not say a computer can't be reached while an update restarts it", async () => {
  await page.viewport(1440, 1000);
  using _computer = installComputer([]);
  await using app = await openApp("/computer");
  await using _other = await saveOfflineComputer("Laptop");
  const id = EnvironmentId.make("environment-Laptop");
  app.router.history.push(`/computer?id=${id}`);
  const tryNow = page.getByRole("button", { name: "Try now" });
  await expect.element(tryNow).toBeVisible();

  using _update = {
    [Symbol.dispose]: () => appAtomRegistry.set(serverUpdateStateAtom(id), { status: "idle" }),
  };
  appAtomRegistry.set(serverUpdateStateAtom(id), {
    status: "running",
    stage: "resuming",
    fromVersion: "1.0.0",
    targetVersion: "1.1.0",
  });
  await expect.element(tryNow).not.toBeInTheDocument();
  await expect.element(page.getByText("Updating", { exact: true }).first()).toBeVisible();
});

it("keeps the sidebar's computer and the open page together", async () => {
  await page.viewport(1440, 1000);
  using _computer = installComputer([]);
  selectSidebarComputer("all");
  using _pick = { [Symbol.dispose]: () => selectSidebarComputer("all") };
  // No computer's page is open here, and unlike a chat it loads at once.
  await using app = await openApp("/computer");
  await using _other = await saveOfflineComputer("Laptop");
  const selected = () =>
    document
      .querySelector("[data-computer][data-active='true'], [data-computer][data-active='']")
      ?.getAttribute("data-computer");

  const openLaptopPage = async () => {
    await userEvent.hover(sidebarRow("environment-Laptop"));
    await page.getByRole("button", { name: "Activity and details of Laptop" }).click();
  };

  // With no page open, a row only selects.
  await userEvent.click(sidebarRow(ENVIRONMENT_ID));
  await vi.waitFor(() => expect(selected()).toBe(ENVIRONMENT_ID));
  expect(app.router.state.location.href).toBe("/computer");

  // All computers stays chosen when a page opens.
  await userEvent.click(sidebarRow("all"));
  await openLaptopPage();
  await expect.element(page.getByRole("heading", { level: 1, name: "Laptop" })).toBeVisible();
  expect(selected()).toBe("all");

  // While a page is open, a row selects its computer and shows its page.
  await userEvent.click(sidebarRow(ENVIRONMENT_ID));
  await expect.element(page.getByRole("heading", { level: 1, name: "Studio" })).toBeVisible();
  expect(selected()).toBe(ENVIRONMENT_ID);
  await openLaptopPage();
  await expect.element(page.getByRole("heading", { level: 1, name: "Laptop" })).toBeVisible();
  expect(selected()).toBe("environment-Laptop");
});
