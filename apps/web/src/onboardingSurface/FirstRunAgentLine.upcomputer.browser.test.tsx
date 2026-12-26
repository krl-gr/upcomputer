import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ProviderInstallState } from "@t3tools/contracts/providerSetup";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import type { ClientTelemetryEvent } from "@t3tools/contracts/server";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// Loaded here so its first transform stays out of a test's timeout.
import "~/components/ChatView";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import {
  answerRpc,
  CODEX_PROVIDER,
  ENVIRONMENT_ID,
  type FakeDriver,
  installFakeEnvironment,
  PROJECT_ID,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";
import { updateNoAgentScreenRecord } from "./noAgentScreenRecord";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer; the app has no other seam for it
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const SCRATCH = { id: ProjectId.make("project-scratch"), title: "scratch" };
const NO_CODEX = {
  ...CODEX_PROVIDER,
  installed: false,
  version: null,
  status: "error",
  auth: { status: "unknown" },
  models: [],
};
const OPENCODE_OFF = {
  ...NO_CODEX,
  instanceId: "opencode",
  driver: "opencode",
  enabled: false,
  status: "disabled",
};

const installState = (
  operationId: string | null,
  overrides: Partial<ProviderInstallState>,
): ProviderInstallState => ({
  driver: ProviderDriverKind.make("opencode"),
  operationId,
  phase: "downloading",
  downloadedBytes: 0,
  totalBytes: 100,
  version: "2.0.0",
  installedVersion: null,
  canRemove: false,
  message: null,
  ...overrides,
});

/** What the server reports, with OpenCode on, once it runs but lists no models. */
const OPENCODE_WITHOUT_MODELS = {
  ...OPENCODE_OFF,
  enabled: true,
  installed: true,
  version: "2.0.0",
  status: "warning",
  statusReason: "models_missing",
};

/** A new user's first launch on a computer without agents. */
async function openWithoutAgents(openCode: { readonly enabled: boolean } = OPENCODE_OFF) {
  const stack = new AsyncDisposableStack();
  // The setup's state outlives the app, so the next test would start in the middle of it.
  stack.defer(() => appAtomRegistry.reset());
  stack.defer(() => updateNoAgentScreenRecord(() => null));
  stack.use(
    installFakeEnvironment([], {
      extraProjects: [SCRATCH],
      scratchWorkspaceRoot: "/workspace/scratch",
      providers: [NO_CODEX, openCode],
      settings: {
        providerInstances: {
          opencode: { driver: "opencode", enabled: openCode.enabled, config: {} },
        },
      },
    }),
  );
  // The server says it made the one project itself, so the workspace is a new user's.
  const welcome = {
    environment: { environmentId: ENVIRONMENT_ID },
    cwd: "/workspace/render",
    projectName: "render",
    bootstrapStatus: "complete",
    bootstrapProjectId: PROJECT_ID,
    bootstrapProjectCreated: true,
  };
  stack.use(
    answerRpc(WS_METHODS.subscribeServerLifecycle, () =>
      Stream.concat(
        Stream.make({ version: 1, sequence: 1, type: "welcome", payload: welcome }),
        Stream.never,
      ),
    ),
  );
  const events: ClientTelemetryEvent[] = [];
  stack.use(
    answerRpc(WS_METHODS.serverRecordClientEvent, (event: never) => {
      events.push(event);
      return Effect.void;
    }),
  );
  let install = installState(null, { phase: "idle" });
  const subscribers = new Set<(state: ProviderInstallState) => void>();
  const push = (state: ProviderInstallState) => {
    install = state;
    for (const notify of subscribers) notify(state);
  };
  stack.use(
    answerRpc(WS_METHODS.providerInstallSubscribe, () =>
      Stream.callback<ProviderInstallState>((queue) =>
        Effect.sync(() => {
          Queue.offerUnsafe(queue, install);
          subscribers.add((state) => Queue.offerUnsafe(queue, state));
        }),
      ),
    ),
  );
  let attempts = 0;
  let outcome: Partial<ProviderInstallState> = {};
  stack.use(
    answerRpc(WS_METHODS.providerInstallStart, () =>
      Effect.sync(() => {
        const operationId = `install-${++attempts}`;
        push(installState(operationId, outcome));
        return installState(operationId, {});
      }),
    ),
  );
  const draftId = DraftId.make("draft-first-run-agent");
  useComposerDraftStore
    .getState()
    .setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, SCRATCH.id), draftId);
  stack.defer(() => useComposerDraftStore.getState().clearDraftThread(draftId));
  // A new user: onboarding is not done yet.
  stack.use(
    await openApp(`/draft/${draftId}`, () => __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS)),
  );
  return {
    events,
    nextInstall: (next: Partial<ProviderInstallState>) => (outcome = next),
    failInstall: (failureReason: ProviderInstallState["failureReason"]) =>
      push(installState(`install-${attempts}`, { phase: "failed", failureReason })),
    [Symbol.asyncDispose]: () => stack.disposeAsync(),
  };
}

it("opens the chat on Install, says there what failed, and leads on from it", async () => {
  await using app = await openWithoutAgents();
  const install = page.getByRole("button", { name: /Install a free agent/ });
  const usageNotice = page.getByText("product usage data");
  await expect.element(install).toBeVisible();
  await expect.element(usageNotice).not.toBeInTheDocument();

  app.nextInstall({ phase: "failed", failureReason: "install_download" });
  await userEvent.click(install);
  const failure = page.getByRole("alert").filter({ hasText: "Your agent didn't download" });
  await expect.element(failure).toBeVisible();
  await expect.element(usageNotice).not.toBeInTheDocument();
  // The line alone says it: the message box stays a normal one, and takes text already.
  await expect.element(page.getByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  await userEvent.click(page.getByTestId("composer-editor"));
  await userEvent.keyboard("Hello");
  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("Hello");

  const report = page.getByRole("button", { name: "Report a problem" });
  const feedback = page.getByRole("textbox", { name: "Your feedback" });
  await userEvent.click(report);
  await expect
    .element(feedback)
    .toHaveValue("Setting up my first agent failed: install_download\n");
  await userEvent.keyboard("{Escape}");

  app.nextInstall({ downloadedBytes: 42 });
  await userEvent.click(page.getByRole("button", { name: "Try again" }));
  await expect
    .element(page.getByRole("status").filter({ hasText: "Setting up your agent" }))
    .toHaveTextContent("Setting up your agent 42%");

  app.failInstall("install_locked");
  // The app's own text from the first report gives way to the new reason.
  await userEvent.click(report);
  await expect.element(feedback).toHaveValue("Setting up my first agent failed: install_locked\n");
  await userEvent.keyboard("{Escape}");
  await userEvent.click(page.getByRole("button", { name: "Connect another agent" }));
  await expect.element(install).toBeVisible();
  expect(app.events).toEqual(
    expect.arrayContaining([
      { event: "onboarding.no_agent_screen", action: "try_again_clicked", reason: "download" },
      {
        event: "onboarding.no_agent_screen",
        action: "setup_another_way_clicked",
        during: "locked",
      },
    ]),
  );
});

it("says so in the line alone when the installed agent lists no models", async () => {
  await using app = await openWithoutAgents(OPENCODE_WITHOUT_MODELS);
  app.nextInstall({ phase: "succeeded" });
  await userEvent.click(page.getByRole("button", { name: /Install a free agent/ }));

  const failure = page.getByRole("alert").filter({ hasText: "Free models aren't available" });
  await expect.element(failure).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect.element(page.getByText("needs attention")).not.toBeInTheDocument();
  await expect.element(page.getByText("Choose model")).not.toBeInTheDocument();
});
