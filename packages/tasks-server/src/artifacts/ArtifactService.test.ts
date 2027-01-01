import { assert, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import {
  ARTIFACT_MAX_ASSET_BYTES,
  ARTIFACT_MAX_ASSETS,
  ARTIFACT_MAX_STATE_LENGTH,
  ArtifactConflict,
  type ArtifactChange,
  type ArtifactId,
} from "@t3tools/tasks-contracts/v1";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import {
  AnalyticsService,
  HtmlRender,
  PreviewBrowserHost,
  runExperimentalFeatureMigrations,
  ServerConfig,
} from "../../../../apps/server/src/extensionApi.ts";
import { makeTestAnalytics } from "../../../../apps/server/testkit/AnalyticsFixtures.ts";
import { TASK_MIGRATION_CONTRIBUTION } from "../persistence/migrations/index.ts";
import * as Artifacts from "./ArtifactService.ts";
import { ArtifactThumbnails, make as makeThumbnails } from "./ArtifactThumbnails.ts";

const project = ProjectId.make("project-1");
const thread = ThreadId.make("thread-1");
const bot = {
  author: { kind: "bot", id: "bot:1", name: "Growth" },
  threadId: thread,
  runId: null,
} as const;
const page = {
  projectId: project,
  title: "Weekly metrics",
  kind: "html",
  content: "<p>1</p>",
} as const;
const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const isConflict = Schema.is(ArtifactConflict);

const previews: Array<string> = [];
const firstUses: Array<unknown> = [];
const services = Layer.effect(ArtifactThumbnails, makeThumbnails).pipe(
  Layer.provideMerge(Artifacts.layer),
  Layer.provide(
    Layer.succeed(AnalyticsService, {
      ...makeTestAnalytics(() => Effect.succeed(true)),
      recordMilestone: (...first) => Effect.sync(() => void firstUses.push(first)),
    }),
  ),
  Layer.provide(
    Layer.succeed(HtmlRender.HtmlRender, {
      preview: (input: { readonly html: string }) => {
        previews.push(input.html);
        return Effect.succeed({
          png: PIXEL,
          width: 960,
          contentHeight: 1280,
          capturedHeight: 1280,
          consoleMessages: [],
        });
      },
    } as never),
  ),
  Layer.provideMerge(
    Layer.effectDiscard(runExperimentalFeatureMigrations([TASK_MIGRATION_CONTRIBUTION])).pipe(
      Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
    ),
  ),
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "artifacts-test-" })),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

it.effect("versions are kept, and the page's state moves on to the next one", () =>
  Effect.gen(function* () {
    const artifacts = yield* Artifacts.ArtifactService;
    const { id } = yield* artifacts.create({ ...page, data: '{"users":1}', tags: ["growth"] }, bot);
    yield* artifacts.updateState({ id, version: 1, patch: { range: "week", open: true } });
    yield* artifacts.updateState({ id, version: 1, patch: { range: "month" } });

    const second = yield* artifacts.update({ id, baseVersion: 1, data: '{"users":2}' }, bot);
    assert.equal(second.currentVersion, 2);
    const v2 = yield* artifacts.version(id, 2);
    assert.equal(v2.content, page.content);
    assert.equal(v2.data, '{"users":2}');
    assert.deepEqual(JSON.parse(v2.state!), { range: "month", open: true });

    // Picks made on v1 before its page heard of v2 reach v2 too, unless v1 was picked on purpose.
    yield* artifacts.updateState({ id, version: 1, patch: { late: true }, latest: true });
    yield* artifacts.updateState({ id, version: 1, patch: { open: false } });
    assert.deepEqual(JSON.parse((yield* artifacts.version(id, 2)).state!), {
      range: "month",
      open: true,
      late: true,
    });
    assert.deepEqual(JSON.parse((yield* artifacts.version(id, 1)).state!), {
      range: "month",
      open: false,
      late: true,
    });

    // A later pick belongs to the version it was made in.
    yield* artifacts.updateState({ id, version: 2, patch: { range: "year" } });
    yield* artifacts.update({ id, baseVersion: 2, content: "<p>3</p>", state: {} }, bot);
    assert.equal((yield* artifacts.version(id, 3)).state, "{}");
    assert.deepEqual(JSON.parse((yield* artifacts.version(id, 1)).state!).range, "month");

    const restored = yield* artifacts.restore(
      { id, version: 1, baseVersion: 3 },
      Artifacts.ARTIFACT_PERSON,
    );
    assert.equal(restored.currentVersion, 4);
    assert.deepInclude(restored.lastChange, { summary: "Restored v1" });
    const v4 = yield* artifacts.version(id, 4);
    assert.equal(v4.data, '{"users":1}');
    assert.deepEqual(JSON.parse(v4.state!).range, "month");
    assert.deepEqual(
      (yield* artifacts.versions(id)).map(({ version, author }) => [version, author.kind]),
      [
        [4, "user"],
        [3, "bot"],
        [2, "bot"],
        [1, "bot"],
      ],
    );
  }).pipe(Effect.provide(services)),
);

it.effect("a write from an older version saves nothing and returns the current one", () =>
  Effect.gen(function* () {
    const artifacts = yield* Artifacts.ArtifactService;
    const { id } = yield* artifacts.create(page, bot);
    yield* artifacts.update({ id, baseVersion: 1, content: "<p>2</p>", data: "two" }, bot);
    const errors = yield* Effect.forEach(
      [
        artifacts.update({ id, baseVersion: 1, content: "<p>lost</p>" }, bot),
        artifacts.update({ id, baseVersion: 1, title: "Lost" }, bot),
        artifacts.restore({ id, version: 1, baseVersion: 1 }, bot),
      ],
      Effect.flip,
    );
    for (const error of errors) {
      assert.isTrue(isConflict(error));
      assert.deepInclude(error, { currentVersion: 2, content: "<p>2</p>", data: "two" });
    }
    assert.deepInclude(yield* artifacts.get(id), { currentVersion: 2, title: page.title });

    // Two writers from the same version: one wins, the other hears about it.
    const both = yield* Effect.forEach(
      ["a", "b"],
      (content) => artifacts.update({ id, baseVersion: 2, content }, bot).pipe(Effect.result),
      { concurrency: "unbounded" },
    );
    assert.deepEqual(both.map((entry) => entry._tag).sort(), ["Failure", "Success"]);
    assert.equal((yield* artifacts.get(id)).currentVersion, 3);
  }).pipe(Effect.provide(services)),
);

it.effect("lists by project, tags and words, and hides archived ones", () =>
  Effect.gen(function* () {
    const artifacts = yield* Artifacts.ArtifactService;
    const metrics = yield* artifacts.create({ ...page, tags: ["Growth", "weekly"] }, bot);
    const notes = yield* artifacts.create({ ...page, kind: "markdown", title: "100% notes" }, bot);
    yield* artifacts.create({ ...page, projectId: ProjectId.make("project-2") }, bot);
    const titles = (input: Parameters<typeof artifacts.list>[0]) =>
      Effect.map(artifacts.list({ projectId: project, ...input }), (found) =>
        found.map(({ title }) => title).sort(),
      );
    assert.deepEqual(yield* titles({}), ["100% notes", "Weekly metrics"]);
    assert.deepEqual(yield* titles({ tags: ["growth"] }), ["Weekly metrics"]);
    assert.deepEqual(yield* titles({ query: "WEEK" }), ["Weekly metrics"]);
    assert.deepEqual(yield* titles({ query: "%" }), ["100% notes"]);
    assert.lengthOf(yield* artifacts.list({}), 3);

    // New words and tags are not a new version of the page.
    const renamed = yield* artifacts.update({ id: notes.id, baseVersion: 1, title: "Notes" }, bot);
    assert.deepInclude(renamed, { title: "Notes", currentVersion: 1 });

    yield* artifacts.setArchived(metrics.id, true);
    assert.deepEqual(yield* titles({}), ["Notes"]);
    assert.deepEqual(yield* titles({ includeArchived: true }), ["Notes", "Weekly metrics"]);
    yield* artifacts.setArchived(metrics.id, false);
    assert.deepEqual(yield* titles({}), ["Notes", "Weekly metrics"]);

    const other = ThreadId.make("thread-2");
    yield* artifacts.create({ ...page, title: "Elsewhere" }, { ...bot, threadId: other });
    assert.deepEqual(yield* titles({ sourceThreadId: other }), ["Elsewhere"]);
    assert.deepEqual(yield* titles({ sourceThreadId: thread }), ["Notes", "Weekly metrics"]);
  }).pipe(Effect.provide(services)),
);

it.effect("bundled files are kept on disk, carried to later versions and drawn in thumbnails", () =>
  Effect.gen(function* () {
    const artifacts = yield* Artifacts.ArtifactService;
    const thumbnails = yield* ArtifactThumbnails;
    const fileSystem = yield* FileSystem.FileSystem;
    const { id } = yield* artifacts.create(
      {
        ...page,
        content: '<img src="asset:logo.png">',
        assets: [{ name: "logo.png", base64: PIXEL }],
      },
      bot,
    );
    yield* artifacts.update({ id, baseVersion: 1, data: "2" }, bot);
    assert.deepEqual(yield* artifacts.asset(id, 2, "logo.png"), {
      mediaType: "image/png",
      base64: PIXEL,
    });

    // Nothing would ever delete what a refused write left behind.
    const stored = fileSystem.readDirectory(artifacts.directory(id), { recursive: true });
    const kept = yield* stored;
    const text = (value: string) => Buffer.from(value).toString("base64");
    const good = { name: "good.png", base64: text("good") };
    const tooLarge = Buffer.alloc(ARTIFACT_MAX_ASSET_BYTES + 1).toString("base64");
    for (const [change, message] of [
      [{ assets: [good, { name: "page.html", base64: PIXEL }] }, "page.html can't be bundled"],
      [{ assets: [good, { name: "empty.png", base64: "" }] }, "empty.png is empty"],
      [{ assets: [good, { name: "broken.png", base64: "!!!!" }] }, "broken.png is empty"],
      [{ assets: [good, { name: "large.png", base64: tooLarge }] }, "large.png is over 5 MB"],
      [
        {
          assets: Array.from({ length: ARTIFACT_MAX_ASSETS }, (_, index) => ({
            name: `${index}.png`,
            base64: text(`${index}`),
          })),
        },
        `at most ${ARTIFACT_MAX_ASSETS} files`,
      ],
      [{ assets: [good], state: { text: "x".repeat(ARTIFACT_MAX_STATE_LENGTH) } }, "state is too"],
    ] as const) {
      const refused = yield* Effect.flip(artifacts.update({ id, baseVersion: 2, ...change }, bot));
      assert.include(refused.message, message);
      assert.deepEqual(yield* stored, kept, message);
    }

    previews.length = 0;
    const request = { id, version: 2, theme: "dark" } as const;
    assert.deepEqual(yield* thumbnails.get(request), { mediaType: "image/png", base64: PIXEL });
    assert.deepEqual(yield* thumbnails.get(request), { mediaType: "image/png", base64: PIXEL });
    assert.lengthOf(previews, 1);
    assert.include(previews[0], `data:image/png;base64,${PIXEL}`);
    assert.deepEqual((yield* fileSystem.readDirectory(artifacts.directory(id))).sort(), [
      "assets",
      "thumbnails",
    ]);
  }).pipe(Effect.provide(services)),
);

it.effect("says once why this computer makes no thumbnails, and tries again after its setup", () =>
  Effect.gen(function* () {
    const artifacts = yield* Artifacts.ArtifactService;
    const fileSystem = yield* FileSystem.FileSystem;
    const setupCommand = "sudo up browser setup";
    const error = new PreviewBrowserHost.PreviewBrowserSandboxError({ setupCommand });
    const setup = { setup: { need: "sandbox", command: setupCommand } } as const;
    let ready = false;
    let launches = 0;
    // Ubuntu's restriction, and the AppArmor profile the setup command writes.
    const ubuntu: FileSystem.FileSystem = {
      ...fileSystem,
      readFileString: (path, encoding) =>
        path.startsWith("/proc/")
          ? Effect.succeed("1\n")
          : fileSystem.readFileString(path, encoding),
      exists: (path) =>
        path === PreviewBrowserHost.APPARMOR_PROFILE_PATH
          ? Effect.sync(() => ready)
          : fileSystem.exists(path),
    };
    const thumbnails = yield* makeThumbnails.pipe(
      Effect.provideService(FileSystem.FileSystem, ubuntu),
      Effect.provideService(HostProcess.Platform, "linux"),
      Effect.provideService(HtmlRender.HtmlRender, {
        preview: () =>
          Effect.suspend(() => {
            launches += 1;
            return ready ? Effect.succeed({ png: PIXEL }) : Effect.fail(error);
          }),
      } as never),
    );
    const [first, second] = yield* Effect.all([
      artifacts.create(page, bot),
      artifacts.create(page, bot),
    ]);
    const get = ({ id }: { readonly id: ArtifactId }, input: { readonly setup?: boolean } = {}) =>
      thumbnails.get({ id, version: 1, theme: "dark", ...input });

    assert.deepEqual(yield* get(first, { setup: true }), setup);
    assert.deepEqual(yield* get(second, { setup: true }), setup);
    // An app from before this answer cannot read it.
    assert.isNull(yield* get(second));
    assert.strictEqual(launches, 1);

    ready = true;
    const picture = { mediaType: "image/png", base64: PIXEL };
    assert.deepEqual(yield* get(first, { setup: true }), picture);
    assert.deepEqual(yield* get(second), picture);
  }).pipe(Effect.provide(services)),
);

it.effect("changes start with a sync and name the chat a new artifact came from", () =>
  Effect.gen(function* () {
    const artifacts = yield* Artifacts.ArtifactService;
    const seen: Array<ArtifactChange> = [];
    const started = yield* Deferred.make<void>();
    const following = yield* artifacts.changes.pipe(
      Stream.tap((change) =>
        Effect.andThen(
          Effect.sync(() => seen.push(change)),
          Deferred.succeed(started, undefined),
        ),
      ),
      Stream.take(3),
      Stream.runDrain,
      Effect.forkChild,
    );
    yield* Deferred.await(started);
    const { id } = yield* artifacts.create(page, bot);
    yield* artifacts.update({ id, baseVersion: 1, content: "<p>2</p>" }, bot);
    yield* Fiber.join(following);
    assert.deepEqual(seen, [
      { kind: "sync", sequence: 0, artifactIds: [] },
      {
        kind: "changed",
        sequence: 1,
        artifactIds: [id],
        created: { artifactId: id, threadId: thread, title: page.title },
      },
      { kind: "changed", sequence: 2, artifactIds: [id] },
    ]);
  }).pipe(Effect.provide(services)),
);

it.effect("the migration adds the tables to an install that has tasks", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const through = (version: number) =>
      runExperimentalFeatureMigrations([
        {
          ...TASK_MIGRATION_CONTRIBUTION,
          migrations: TASK_MIGRATION_CONTRIBUTION.migrations.filter(
            (migration) => migration.version <= version,
          ),
        },
      ]);
    yield* through(46);
    yield* sql`UPDATE task_settings SET workflow_version = 7 WHERE id = 1`;
    yield* through(47);
    yield* through(47);
    assert.deepEqual(yield* sql`SELECT workflow_version AS "v" FROM task_settings`, [{ v: 7 }]);
    assert.deepEqual(yield* sql`SELECT * FROM artifacts`, []);
    assert.deepEqual(yield* sql`SELECT * FROM artifact_versions`, []);
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);

it.effect("a new artifact is a first use, by whoever made it and with nothing it says", () =>
  Effect.gen(function* () {
    const artifacts = yield* Artifacts.ArtifactService;
    firstUses.length = 0;
    const { id } = yield* artifacts.create(page, Artifacts.ARTIFACT_PERSON);
    yield* artifacts.update({ id, baseVersion: 1, content: "<p>2</p>" }, bot);
    yield* artifacts.create(page, bot);
    assert.deepEqual(firstUses, [
      ["app.first_artifact_created", { via: "app" }],
      ["app.first_artifact_created", { via: "agent" }],
    ]);
  }).pipe(Effect.provide(services)),
);
