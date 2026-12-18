// oxlint-disable effecttsgo/node-builtin-import -- a one-off maintenance script with no
// Effect runtime; it only spawns vitest and reads and writes files.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const MIN_RECORDED_SECONDS = 0.5;

export interface VitestJsonReport {
  readonly testResults: ReadonlyArray<{
    readonly name: string;
    readonly startTime: number;
    readonly endTime: number;
  }>;
}

const serverDir = NodeURL.fileURLToPath(new URL("..", import.meta.url));
const weightsPath = NodePath.join(serverDir, "src/testUtils/shardWeights.json");

// `node --run` finds the package's vp; failed tests still report durations, so ignore exit status.
function runLocalReport(): VitestJsonReport {
  const reportDir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-server-test-report-"));
  const reportPath = NodePath.join(reportDir, "report.json");
  NodeChildProcess.spawnSync(
    process.execPath,
    ["--run", "test", "--", "--reporter=json", `--outputFile=${reportPath}`],
    { cwd: serverDir, stdio: "inherit" },
  );
  const report: VitestJsonReport = JSON.parse(NodeFS.readFileSync(reportPath, "utf8"));
  NodeFS.rmSync(reportDir, { recursive: true, force: true });
  return report;
}

// Report paths are absolute on the machine that wrote them; key by the path inside apps/server.
// Anything else (another package, a path that leaves the folder) is not a server test file.
export function serverRelative(name: string): string | undefined {
  const normalized = name.replaceAll("\\", "/");
  const marker = "/apps/server/";
  const start = normalized.indexOf(marker);
  if (start === -1) return undefined;
  const relative = NodePath.posix.normalize(normalized.slice(start + marker.length));
  return relative.startsWith("../") || relative === ".." || relative.startsWith("/")
    ? undefined
    : relative;
}

const median = (values: ReadonlyArray<number>) => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

// Each report adds one sample per file; a file in several reports (shards of several CI runs)
// gets the median.
export function shardWeights(reports: ReadonlyArray<VitestJsonReport>): Record<string, number> {
  const samples = new Map<string, Array<number>>();
  for (const file of reports.flatMap((report) => report.testResults)) {
    const key = serverRelative(file.name);
    if (key === undefined) continue;
    samples.set(key, [...(samples.get(key) ?? []), file.endTime - file.startTime]);
  }
  return Object.fromEntries(
    [...samples]
      .map(([key, values]) => [key, Math.round(median(values) / 100) / 10] as const)
      .filter(([, seconds]) => seconds >= MIN_RECORDED_SECONDS)
      .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

// Record CI's Linux shard reports (several runs give medians); without arguments, run locally:
//   gh run download <run-id> -R krl-gr/upcomputer -p 'server-test-report-*' -D <dir>
//   node apps/server/scripts/update-test-shard-weights.ts <dir>/*/*.json
if (import.meta.main) {
  const reportPaths = process.argv.slice(2);
  const reports: ReadonlyArray<VitestJsonReport> =
    reportPaths.length > 0
      ? reportPaths.map((reportPath) => JSON.parse(NodeFS.readFileSync(reportPath, "utf8")))
      : [runLocalReport()];
  NodeFS.writeFileSync(weightsPath, `${JSON.stringify(shardWeights(reports), null, 2)}\n`);
}
