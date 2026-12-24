import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import { assert, it } from "@effect/vitest";
import { TaskAgentId, TaskAgentRunId } from "@t3tools/tasks-contracts/v1";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";
import { runExperimentalFeatureMigrations } from "../../../../../apps/server/src/extensionApi.ts";
import { TaskRepository } from "../TaskRepository.ts";
import { TaskRepositoryLive } from "../TaskRepositoryLive.ts";
import { TASK_MIGRATION_CONTRIBUTION } from "./index.ts";

it.effect("workers and runs saved before linked computers stay on this one", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* runExperimentalFeatureMigrations([
      {
        ...TASK_MIGRATION_CONTRIBUTION,
        migrations: TASK_MIGRATION_CONTRIBUTION.migrations.filter(({ version }) => version < 48),
      },
    ]);
    const at = "2026-12-01T00:00:00.000Z";
    const modelSelection = { instanceId: "codex", model: "gpt-5.4" };
    const config = { role: "Dev", modelSelection, instructions: "Work." };
    yield* sql`INSERT INTO task_agents (
      id, project_id, name, enabled, start_statuses_json, start_tags_json, config_json,
      start_run_statuses_json, created_at, updated_at
    ) VALUES ('dev', NULL, 'Dev', 1, '["To Do"]', '[]', ${JSON.stringify(config)}, '[]', ${at}, ${at})`;
    yield* sql`INSERT INTO task_agent_runs (
      id, task_id, agent_id, thread_id, status, model_selection_json, started_at
    ) VALUES (
      'run', 'task', 'dev', 'thread', 'running', ${JSON.stringify(modelSelection)}, ${at}
    )`;
    yield* runExperimentalFeatureMigrations([TASK_MIGRATION_CONTRIBUTION]);
    const repository = yield* TaskRepository;
    const agent = yield* repository.getAgentById({ id: TaskAgentId.make("dev") });
    const run = yield* repository.getAgentRunById({ id: TaskAgentRunId.make("run") });
    assert.strictEqual(Option.getOrThrow(agent).runOn, null);
    assert.strictEqual(Option.getOrThrow(run).remoteEnvironmentId, null);
    assert.strictEqual(Option.getOrThrow(run).remoteThreadId, null);
    assert.strictEqual(Option.getOrThrow(run).remoteStop, null);
    assert.deepStrictEqual(yield* repository.listRemoteStops(), []);
  }).pipe(
    Effect.provide(
      TaskRepositoryLive.pipe(Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" }))),
    ),
  ),
);
