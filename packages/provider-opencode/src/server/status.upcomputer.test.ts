import * as NodeAssert from "node:assert/strict";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";

import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import { OpenCodeSettings } from "../settings.ts";
import { loadOpenCode2Catalog } from "./openCode2Catalog.ts";
import * as OpenCodeRuntime from "./OpenCodeRuntime.ts";
import * as OpenCodeServerOwner from "./OpenCodeServerOwner.ts";
import {
  checkOpenCodeProviderStatus,
  openCode2ProviderModels,
  type OpenCode2Model,
} from "./status.ts";
import * as OpenCode2Client from "./v2/OpenCode2Client.ts";
import type { ProbedOpenCode } from "./versionProbe.ts";

const decodeOpenCodeSettings = Schema.decodeSync(OpenCodeSettings);

const runtimeError = (operation: string, reason?: OpenCodeRuntime.OpenCodeStartupFailureReason) =>
  new OpenCodeRuntime.OpenCodeRuntimeError({
    operation,
    // Paths and CLI output stay in `detail`, never in the category.
    detail: "/Users/someone/.local/share/opencode/opencode.db: failed",
    ...(reason === undefined ? {} : { reason }),
  });

const inventoryWithModels = (models: Record<string, unknown>) =>
  ({
    providerList: {
      connected: ["opencode"],
      all: [{ id: "opencode", name: "OpenCode Zen", models }],
      default: {},
    },
    agents: [],
    skills: [],
    commands: [],
  }) as unknown as OpenCodeRuntime.OpenCodeInventory;

const READY_INVENTORY = inventoryWithModels({
  "big-pickle": { id: "big-pickle", name: "Big Pickle", variants: {} },
});

interface Fixture {
  readonly probe?: Effect.Effect<ProbedOpenCode, OpenCodeRuntime.OpenCodeRuntimeError>;
  readonly start?: Effect.Effect<never, OpenCodeRuntime.OpenCodeRuntimeError>;
  readonly connect?: Effect.Effect<never, OpenCodeRuntime.OpenCodeRuntimeError>;
  readonly inventory?: () => Effect.Effect<
    OpenCodeRuntime.OpenCodeInventory,
    OpenCodeRuntime.OpenCodeRuntimeError
  >;
  readonly openCode2Models?: Effect.Effect<
    ReadonlyArray<OpenCode2Model>,
    OpenCodeRuntime.OpenCodeRuntimeError
  >;
  readonly serverUrl?: string;
}

const runtimeDouble = (fixture: Fixture): OpenCodeRuntime.OpenCodeRuntime["Service"] => ({
  startOpenCodeServerProcess: () =>
    fixture.start ??
    Effect.succeed({
      url: "http://127.0.0.1:4301",
      version: "1.14.19",
      isRunning: Effect.succeed(true),
      exitCode: Effect.never,
    }),
  connectToOpenCodeServer: ({ serverUrl }) =>
    fixture.connect ??
    Effect.succeed({
      url: serverUrl ?? "http://127.0.0.1:4301",
      version: "1.14.19",
      exitCode: null,
      external: Boolean(serverUrl),
    }),
  runOpenCodeCommand: () => Effect.succeed({ stdout: "", stderr: "", code: 0 }),
  createOpenCodeSdkClient: () => Effect.succeed({} as never),
  loadOpenCodeInventory: () => fixture.inventory?.() ?? Effect.succeed(READY_INVENTORY),
  loadOpenCodeSkills: () => Effect.succeed([]),
});

const check = (fixture: Fixture) => {
  const runtime = runtimeDouble(fixture);
  const settings = decodeOpenCodeSettings({
    enabled: true,
    binaryPath: "opencode",
    serverUrl: fixture.serverUrl ?? "",
    serverPassword: "",
    customModels: [],
  });
  return Effect.scoped(
    Effect.gen(function* () {
      const serverOwner = yield* OpenCodeServerOwner.make({
        binaryPath: settings.binaryPath,
        directory: process.cwd(),
      });
      return yield* checkOpenCodeProviderStatus(
        settings,
        process.cwd(),
        fixture.probe ?? Effect.succeed({ generation: "v1", version: "1.14.19" }),
        fixture.openCode2Models ?? Effect.succeed([]),
        // No catalog refresh, so a test clock reaches only the inventory's deadline.
        { OPENCODE_DISABLE_MODELS_FETCH: "true" },
      ).pipe(Effect.provideService(OpenCodeServerOwner.OpenCodeServerOwner, serverOwner));
    }),
  ).pipe(Effect.provideService(OpenCodeRuntime.OpenCodeRuntime, runtime));
};

const V2 = Effect.succeed({ generation: "v2", version: "2.0.18" } as const);

it.layer(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))(
  "checkOpenCodeProviderStatus statusReason",
  (it) => {
    it.effect.each<{ readonly name: string; readonly reason: string | undefined } & Fixture>([
      { name: "a ready check", reason: undefined },
      {
        name: "a program that is gone",
        reason: "not_found",
        probe: Effect.fail(runtimeError("runOpenCodeCommand", "not_found")),
      },
      {
        name: "a program the computer refused to run",
        reason: "blocked",
        probe: Effect.fail(runtimeError("runOpenCodeCommand", "blocked")),
      },
      {
        name: "a timed-out version probe",
        reason: "startup_timeout",
        probe: Effect.fail(runtimeError("probeOpenCodeBinary", "timeout")),
      },
      {
        name: "a locked database at serve",
        reason: "migration",
        start: Effect.fail(runtimeError("startOpenCodeServerProcess", "databaseLocked")),
      },
      {
        name: "a timed-out serve",
        reason: "startup_timeout",
        start: Effect.fail(runtimeError("startOpenCodeServerProcess", "timeout")),
      },
      {
        name: "a serve that exited during startup",
        reason: "exited",
        start: Effect.fail(runtimeError("startOpenCodeServerProcess", "exited")),
      },
      {
        name: "a serve that could not read its settings",
        reason: "config_invalid",
        start: Effect.fail(runtimeError("startOpenCodeServerProcess", "config_invalid")),
      },
      {
        name: "a failed model list",
        reason: "models_missing",
        inventory: () => Effect.fail(runtimeError("provider.list")),
      },
      {
        name: "an empty model catalog",
        reason: "models_missing",
        inventory: () => Effect.succeed(inventoryWithModels({})),
      },
      {
        name: "an OpenCode 2 model list that failed",
        reason: "models_missing",
        probe: V2,
        openCode2Models: Effect.fail(runtimeError("model.list")),
      },
      {
        name: "an OpenCode 2 with no models",
        reason: "models_missing",
        probe: V2,
      },
      {
        name: "a configured server that rejects the password",
        reason: "auth",
        serverUrl: "http://127.0.0.1:4096",
        connect: Effect.fail(
          new OpenCodeRuntime.OpenCodeRuntimeError({
            operation: "global.health",
            detail: "401 Unauthorized",
          }),
        ),
      },
    ])("reports $name as $reason", ({ name: _name, reason, ...fixture }) =>
      Effect.gen(function* () {
        const snapshot = yield* check(fixture);

        NodeAssert.equal(snapshot.status === "ready", reason === undefined);
        NodeAssert.equal(snapshot.statusReason, reason);
        NodeAssert.doesNotMatch(snapshot.message ?? "", /someone/u);
        // Only a missing program reads as "not installed".
        NodeAssert.equal(snapshot.installed, reason !== "not_found");
      }),
    );

    it.effect("ends a check whose model list never answers, so the next one can run", () =>
      Effect.gen(function* () {
        let inventoryCalls = 0;
        const fixture: Fixture = {
          inventory: () => {
            inventoryCalls += 1;
            return inventoryCalls === 1 ? Effect.never : Effect.succeed(READY_INVENTORY);
          },
        };
        const hung = yield* check(fixture).pipe(Effect.forkChild);

        yield* Effect.yieldNow;
        yield* TestClock.adjust("15 seconds");
        const timedOut = yield* Fiber.join(hung);
        NodeAssert.equal(timedOut.status, "error");
        NodeAssert.equal(timedOut.statusReason, "startup_timeout");

        const retried = yield* check(fixture);
        NodeAssert.equal(retried.status, "ready");
      }).pipe(Effect.provide(TestClock.layer())),
    );
  },
);

const listed = (slug: string, released: number, rest: Record<string, unknown> = {}) => {
  const [providerID = "", id = ""] = slug.split("/");
  return {
    id,
    modelID: id,
    providerID,
    name: id,
    capabilities: { tools: true, input: ["text"], output: ["text"] },
    variants: [],
    time: { released },
    cost: [{ input: 0, output: 0, cache: { read: 0, write: 0 } }],
    status: "active",
    enabled: true,
    limit: { context: 1000, output: 1000 },
    ...rest,
  };
};
const paid = { cost: [{ input: 1, output: 2, cache: { read: 0, write: 0 } }] };
const free = "opencode/deepseek-v4.1-flash-free";
const zen = [listed(free, 3), listed("opencode/big-pickle", 2)];
const claude = "anthropic/claude-sonnet-5-6";
const openai = "openai/gpt-6";
const ollama = "ollama/codellama";
const lmstudio = "lmstudio/qwen3";
const custom = "mine/m1";
// OpenCode dates a model server's own models 0, so they come last.
const found = [...zen, listed(ollama, 0)];
const signedIn = [listed(claude, 4, paid), ...found];
const document = (info: Record<string, unknown>) => [{ type: "document", path: "/c.json", info }];
const providerDefinition = { ollama: { settings: { baseURL: "http://127.0.0.1:11434/v1" } } };

const buildAgent = (slug: string | undefined) => {
  const [providerID, id] = slug?.split("/") ?? [];
  return {
    id: "build",
    name: "Build",
    request: { settings: {}, headers: {}, body: {} },
    mode: "primary",
    hidden: false,
    permissions: [],
    ...(slug === undefined ? {} : { model: { providerID, id } }),
  };
};

interface Person {
  readonly models: ReadonlyArray<ReturnType<typeof listed>>;
  /** What OpenCode names: the configured model, else the last session's, else the first listed. */
  readonly named?: string;
  readonly config?: ReadonlyArray<Record<string, unknown>>;
  /** The model of the build agent, as its Markdown file sets it. */
  readonly agentModel?: string;
  readonly integrations?: ReadonlyArray<string>;
  readonly unread?: Readonly<Record<string, "fails" | "hangs">>;
  readonly before: string;
  readonly after: string;
}

const unchanged = (slug: string) => ({ before: slug, after: slug });

it.effect.each<readonly [string, Person]>([
  ["nothing but free models", { models: zen, ...unchanged(free) }],
  ["Ollama found by itself", { models: found, before: ollama, after: free }],
  [
    "LM Studio found by itself",
    { models: [...zen, listed(lmstudio, 0)], before: lmstudio, after: free },
  ],
  ["a last session on a found Ollama", { models: found, named: ollama, ...unchanged(ollama) }],
  ["nothing but a found Ollama", { models: [listed(ollama, 0)], ...unchanged(ollama) }],
  [
    "a found Ollama and no live free model",
    {
      models: [listed(free, 3, { status: "deprecated" }), listed(ollama, 0)],
      ...unchanged(ollama),
    },
  ],
  [
    "Ollama in opencode.json",
    { models: found, config: document({ providers: providerDefinition }), ...unchanged(ollama) },
  ],
  [
    "an Ollama model set in opencode.json",
    { models: found, named: ollama, config: document({ model: ollama }), ...unchanged(ollama) },
  ],
  [
    "an agent on an Ollama model",
    {
      models: found,
      config: document({ agents: { build: { model: ollama } } }),
      ...unchanged(ollama),
    },
  ],
  ["an agent file on an Ollama model", { models: found, agentModel: ollama, ...unchanged(ollama) }],
  [
    "an agent file on a free model",
    { models: found, agentModel: free, before: ollama, after: free },
  ],
  [
    "a command on an Ollama model",
    {
      models: found,
      config: document({ commands: { fix: { template: "Fix it", model: ollama } } }),
      ...unchanged(ollama),
    },
  ],
  [
    "Ollama connected with a key",
    { models: found, integrations: ["ollama"], ...unchanged(ollama) },
  ],
  ...(["/api/config", "/api/agent", "/api/model/default", "/api/provider"] as const).flatMap(
    (path) =>
      (["fails", "hangs"] as const).map((how): readonly [string, Person] => [
        `Ollama while ${path} ${how}`,
        { models: found, unread: { [path]: how }, ...unchanged(ollama) },
      ]),
  ),
  [
    "Ollama while no optional read answers",
    {
      models: found,
      unread: { "/api/config": "hangs", "/api/agent": "hangs", "/api/model/default": "hangs" },
      ...unchanged(ollama),
    },
  ],
  ["a sign-in", { models: signedIn, ...unchanged(claude) }],
  [
    "a sign-in and a last session on Ollama",
    { models: signedIn, named: ollama, ...unchanged(ollama) },
  ],
  [
    "a sign-in and an environment key",
    { models: [listed(claude, 5, paid), listed(openai, 4, paid), ...found], ...unchanged(claude) },
  ],
  [
    "a last session on another sign-in",
    {
      models: [listed(claude, 5, paid), listed(openai, 4, paid), ...found],
      named: openai,
      ...unchanged(openai),
    },
  ],
  [
    "a model set in opencode.json",
    {
      models: [listed(claude, 5, paid), listed(openai, 4, paid), ...found],
      named: openai,
      config: document({ model: openai }),
      ...unchanged(openai),
    },
  ],
  ["an environment key", { models: [listed(openai, 4, paid), ...found], ...unchanged(openai) }],
  ["a Zen key", { models: [listed("opencode/gpt-6", 4, paid), ...found], ...unchanged(ollama) }],
  [
    "a custom provider",
    {
      models: [...zen, listed(custom, 0)],
      config: document({ providers: { mine: {} } }),
      ...unchanged(custom),
    },
  ],
  [
    "a custom provider listed after a found Ollama",
    {
      models: [...found, listed(custom, 0)],
      config: document({ providers: { mine: {} } }),
      ...unchanged(ollama),
    },
  ],
])("keeps the default OpenCode 2 model of a user with %s", ([, person]) =>
  Effect.gen(function* () {
    const { models, config = [], integrations = [], unread = {}, before, after } = person;
    const location = { directory: "/project" };
    const providers = [...new Set(models.map((model) => model.providerID))].map((id) => ({
      id,
      name: id,
      activation: "enabled",
      package: "",
      ...(integrations.includes(id) || !["ollama", "lmstudio", "mine"].includes(id)
        ? { integrationID: id }
        : {}),
    }));
    const replies: Readonly<Record<string, unknown>> = {
      "/api/model": { location, data: models },
      "/api/model/default": {
        location,
        data:
          models.find((model) => `${model.providerID}/${model.id}` === person.named) ?? models[0],
      },
      "/api/provider": { location, data: providers },
      "/api/config": config,
      "/api/agent": { location, data: [buildAgent(person.agentModel)] },
    };
    const http = HttpClient.make((request) => {
      const path = new URL(request.url).pathname;
      if (unread[path] === "hangs") return Effect.never;
      const status = unread[path] === "fails" ? 500 : 200;
      return Effect.succeed(
        HttpClientResponse.fromWeb(request, Response.json(replies[path] ?? null, { status })),
      );
    });
    const fiber = yield* Effect.gen(function* () {
      const opencode = yield* OpenCode2Client.OpenCode2Client;
      const { client } = yield* opencode.connect({
        baseUrl: "http://127.0.0.1:4096",
        password: "secret",
      });
      return yield* loadOpenCode2Catalog(client, "/project");
    }).pipe(
      Effect.provide(
        OpenCode2Client.layer.pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient, http))),
      ),
      Effect.forkChild,
    );
    // The optional reads share one second; only the provider names may take longer.
    yield* TestClock.adjust(unread["/api/provider"] ? "3 seconds" : "1 second");
    const catalog = yield* Fiber.join(fiber);

    const defaultOf = (listing: ReadonlyArray<OpenCode2Model>) =>
      openCode2ProviderModels({ customModels: [] }, listing)
        .filter((model) => model.isDefault)
        .map((model) => model.slug);
    // The order from before found model servers were told apart.
    NodeAssert.deepEqual(defaultOf(catalog.map((model) => ({ ...model, discovered: false }))), [
      before,
    ]);
    NodeAssert.deepEqual(defaultOf(catalog), [after]);
  }),
);
