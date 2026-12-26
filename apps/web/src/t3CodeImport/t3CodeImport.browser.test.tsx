import "~/index.css";

import {
  T3_CODE_IMPORT_RPC_METHODS as M,
  type T3CodeImportResult,
  type T3CodeImportStart,
  type T3CodeImportStatus,
  type T3CodeScan,
} from "@t3tools/contracts/t3CodeImport";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// Loaded here so its first transform stays out of a test's timeout.
import "~/components/ChatView";
import { getClientSettings } from "~/hooks/useSettings";
import {
  answerRpc,
  ENVIRONMENT_ID,
  type FakeDriver,
  installFakeEnvironment,
  threadWithHistory,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer; the app has no other seam for it
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const LATEST = threadWithHistory("latest", 1);

const FOUND: T3CodeScan = {
  kind: "found",
  data: {
    folder: "~/.t3/userdata",
    lastUsedAt: "2026-12-01T10:00:00.000Z",
    projects: [
      { id: "web", title: "lighthouse-web", path: "~/code/web", threads: 42, state: "new" },
      { id: "api", title: "orders-api", path: "~/code/api", threads: 38, state: "here" },
      { id: "old", title: "prototype", path: "~/prototype", threads: 3, state: "missing" },
    ],
    settings: { changed: 2, keptHere: 0 },
    shortcuts: { changed: 0, keptHere: 0 },
    clientSettings: { fontSizeCode: 17 },
    importedAt: null,
  },
};

const RESULT: T3CodeImportResult = {
  projects: 2,
  joined: 1,
  threads: 80,
  archived: 20,
  failedThreads: 0,
  settings: 3,
  settingsKept: 0,
  shortcuts: 0,
  worktrees: 0,
  latestThreadId: LATEST.id,
};

/** The app at `path`, with the server's side of the import driven by the test. */
async function openWithT3Code(
  path: string,
  scanOf: (folder: string | undefined) => T3CodeScan = () => FOUND,
) {
  await page.viewport(1280, 900);
  let status: T3CodeImportStatus = { offerOpen: true, job: null };
  const watchers = new Set<Queue.Enqueue<T3CodeImportStatus>>();
  const set = (next: Partial<T3CodeImportStatus>) => {
    status = { ...status, ...next };
    for (const watcher of watchers) Queue.offerUnsafe(watcher, status);
  };
  const scan = vi.fn(scanOf);
  const start = vi.fn((_input: T3CodeImportStart) =>
    set({ job: { kind: "running", step: "threads", done: 20, total: 80 } }),
  );
  const stack = new AsyncDisposableStack();
  stack.use(installFakeEnvironment([LATEST]));
  const answer = (method: string, reply: (input: never) => unknown) =>
    stack.use(answerRpc(method, (input) => Effect.sync(() => reply(input))));
  stack.use(
    answerRpc(M.watch, () =>
      Stream.callback<T3CodeImportStatus>((queue) =>
        Effect.sync(() => {
          watchers.add(queue);
          Queue.offerUnsafe(queue, status);
        }),
      ),
    ),
  );
  answer(M.scan, ({ folder }: { readonly folder?: string }) => scan(folder));
  answer(M.start, start);
  answer(M.clear, () => set({ job: null }));
  answer(M.dismiss, () => set({ offerOpen: false }));
  const { router } = stack.use(await openApp(path));
  return { router, scan, start, set, [Symbol.asyncDispose]: () => stack.disposeAsync() };
}

const card = () => page.getByRole("region", { name: "Import from T3 Code" });

it("imports from the sidebar card, which follows it to the latest thread", async () => {
  await using app = await openWithT3Code("/");
  await expect.element(card()).toBeVisible();
  expect(app.scan).not.toHaveBeenCalled();

  await userEvent.click(card().getByRole("button", { name: "Start" }));
  await expect.element(page.getByText("orders-api")).toBeVisible();
  await expect.element(page.getByRole("checkbox", { name: /^Settings/ })).toBeChecked();
  await userEvent.click(page.getByRole("button", { name: "Import", exact: true }));
  await vi.waitFor(() =>
    expect(app.start).toHaveBeenCalledWith({
      folder: "~/.t3/userdata",
      projectIds: ["web", "api"],
      settings: true,
      shortcuts: false,
      clientSettings: { applied: 1, kept: 0 },
    }),
  );
  await vi.waitFor(() => expect(getClientSettings().fontSizeCode).toBe(17));

  await expect.element(page.getByText("20 of 80 threads")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Hide" }));
  await expect.element(card().getByText("Importing from T3 Code")).toBeVisible();
  app.set({ offerOpen: false, job: { kind: "done", result: RESULT } });
  await userEvent.click(card().getByRole("button", { name: "Show" }));
  await userEvent.click(page.getByRole("button", { name: "Open latest thread" }));
  await vi.waitFor(() =>
    expect(app.router.state.location.pathname).toBe(`/${ENVIRONMENT_ID}/${LATEST.id}`),
  );
  await expect.element(card()).not.toBeInTheDocument();
});

it("goes away when it is dismissed", async () => {
  await using _app = await openWithT3Code("/");
  await userEvent.click(card().getByRole("button", { name: "Not now" }));
  await expect.element(card()).not.toBeInTheDocument();
});

it("asks for another folder in Settings when T3 Code is not in the usual place", async () => {
  await using app = await openWithT3Code("/settings/projects", (folder) =>
    folder === "/moved/t3"
      ? FOUND
      : { kind: "notFound", folder: folder ?? "~/.t3/userdata", picked: folder !== undefined },
  );
  await expect.element(page.getByText("Not found in ~/.t3/userdata.")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Choose folder" }));
  const field = page.getByRole("textbox", { name: "T3 Code data folder" });
  await userEvent.type(field, "/wrong{Enter}");
  await expect.element(page.getByText("There is no T3 Code data in this folder.")).toBeVisible();
  await userEvent.clear(field);
  await userEvent.type(field, "/moved/t3{Enter}");
  await expect.element(page.getByText("lighthouse-web")).toBeVisible();
  expect(app.scan.mock.calls).toEqual([[undefined], ["/wrong"], ["/moved/t3"]]);
});
