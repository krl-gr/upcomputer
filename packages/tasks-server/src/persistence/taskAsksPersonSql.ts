import { ASKING_TASK_STATUSES } from "@t3tools/tasks-contracts/v1";
import type * as SqlClient from "effect/sql/SqlClient";
import type * as Statement from "effect/sql/Statement";

/** `taskAsksPerson` for a status column. */
export const taskAsksPersonSql = (sql: SqlClient.SqlClient, status: Statement.Fragment) =>
  sql`lower(trim(${status})) IN ${sql.in(ASKING_TASK_STATUSES.map((name) => name.toLowerCase()))}`;
