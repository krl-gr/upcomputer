// @effect-diagnostics nodeBuiltinImport:off - read synchronously while vite.config.ts loads.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

// Starting every package's test project costs ~20 s before the first test on an Intel Mac, so a
// repo-root `vp test run <paths>` starts only the projects that own those paths. Anything this
// cannot read with certainty starts every project, which is never wrong, only slower.

export interface RootTestProjects {
  readonly packages: ReadonlyArray<string>;
  readonly root: boolean;
}

// Vitest commands whose positional arguments are test filters.
const FILTER_COMMANDS = new Set(["run", "watch", "dev"]);
// Flags that take a value in the next argument unless written as `--flag=value`.
const VALUE_FLAGS = new Set([
  "-c",
  "--config",
  "-t",
  "--testNamePattern",
  "--outputFile",
  "--reporter",
  "--shard",
  "--maxWorkers",
  "--max-workers",
  "--environment",
  "--pool",
  "--mode",
  "--exclude",
  "--testTimeout",
  "--test-timeout",
  "--hookTimeout",
  "--hook-timeout",
  "--bail",
  "--retry",
  "--sequence.seed",
  "--maxConcurrency",
  "--max-concurrency",
]);
// Flags that take no value, so a path after them is still a path.
const BOOLEAN_FLAGS = new Set([
  "--run",
  "--passWithNoTests",
  "--silent",
  "-u",
  "--update",
  "--allowOnly",
  "--globals",
  "--isolate",
  "--file-parallelism",
  "--fileParallelism",
  "--coverage",
  "--hideSkippedTests",
  "--logHeapUsage",
  "--clearScreen",
]);
// Flags that select tests some other way than by path.
const ALL_PROJECT_FLAGS = new Set(["--project", "--changed", "--related", "--dir", "-r", "--root"]);

const ALL = (packages: ReadonlyArray<string>): RootTestProjects => ({ packages, root: true });

// `argv` is the process.argv of the process loading the config; `vp test` runs the vitest binary.
// `aliases` maps a directory outside the packages to the package whose config owns its tests.
export const selectRootTestProjects = (input: {
  readonly argv: ReadonlyArray<string>;
  readonly repoRoot: string;
  readonly cwd: string;
  readonly packages: ReadonlyArray<string>;
  readonly aliases: Readonly<Record<string, string>>;
  readonly exists?: (path: string) => boolean;
}): RootTestProjects => {
  const exists = input.exists ?? NodeFS.existsSync;
  const all = ALL(input.packages);
  // `vp lint` and other tools load this config too; only vitest's arguments are read here.
  if (!/[\\/]vitest(\.mjs)?$/.test(input.argv[1] ?? "")) return all;
  const args = input.argv.slice(2);
  if (args[0] !== undefined && !args[0].startsWith("-")) {
    if (!FILTER_COMMANDS.has(args[0])) return all;
    args.shift();
  }

  const positionals: Array<string> = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (!arg.startsWith("-")) {
      positionals.push(arg);
      continue;
    }
    const name = arg.split("=", 1)[0]!;
    // Dotted options (`--outputFile.json`, `--coverage.reportsDirectory`) mostly take a value.
    const base = name.split(".", 1)[0]!;
    if (ALL_PROJECT_FLAGS.has(name) || ALL_PROJECT_FLAGS.has(base)) return all;
    if (arg.includes("=") || BOOLEAN_FLAGS.has(name) || name.startsWith("--no-")) continue;
    if (VALUE_FLAGS.has(name) || VALUE_FLAGS.has(base)) {
      index++;
      continue;
    }
    // An unknown flag before a positional may be taking it as its value: no way to tell.
    const next = args[index + 1];
    if (next !== undefined && !next.startsWith("-")) return all;
  }
  if (positionals.length === 0) return all;

  const files: Array<string> = [];
  for (const positional of positionals) {
    const absolute = NodePath.resolve(input.cwd, positional);
    // A filter that is not a path matches file names anywhere.
    if (!exists(absolute)) return all;
    const file = NodePath.relative(input.repoRoot, absolute).replaceAll("\\", "/");
    if (file === "" || file === ".." || file.startsWith("../") || NodePath.isAbsolute(file)) {
      return all;
    }
    files.push(file);
  }

  const owners = new Set<string>();
  let root = false;
  const inside = (file: string, dir: string) => file === dir || file.startsWith(`${dir}/`);
  const directories = [
    ...input.packages.map((dir) => [dir, dir] as const),
    ...Object.entries(input.aliases),
  ];
  for (const file of files) {
    const owner = directories.find(([dir]) => inside(file, dir));
    if (owner) {
      owners.add(owner[1]);
      continue;
    }
    // A folder such as `apps` or `native` holds root tests and whole packages.
    root = true;
    for (const [dir, pkg] of directories) {
      if (dir.startsWith(`${file}/`)) owners.add(pkg);
    }
  }
  return { packages: input.packages.filter((dir) => owners.has(dir)), root };
};
