import { describe, expect, it } from "vite-plus/test";

import { selectRootTestProjects } from "./root-test-projects.ts";

const ROOT = "/repo";
const PACKAGES = ["apps/desktop", "apps/server", "apps/web", "packages/client-runtime"];
const EXISTING = new Set([
  "/repo",
  "/repo/apps",
  "/repo/apps/server",
  "/repo/apps/server/src/a.test.ts",
  "/repo/apps/web/src/b.test.ts",
  "/repo/apps/marketing/src/c.test.ts",
  "/repo/packages",
  "/repo/packages/contracts/src/d.test.ts",
  "/repo/native",
  "/repo/native/kde-snap-shot/e.test.ts",
  "/repo/scripts/f.test.ts",
  "/repo/vite.config.ts",
  "/repo/report.json",
  "/elsewhere/g.test.ts",
]);

const select = (args: ReadonlyArray<string>, cwd = ROOT) =>
  selectRootTestProjects({
    argv: ["/bin/node", "/repo/node_modules/vitest/vitest.mjs", ...args],
    repoRoot: ROOT,
    cwd,
    packages: PACKAGES,
    aliases: { "native/kde-snap-shot": "apps/desktop" },
    exists: (path) => EXISTING.has(path),
  });

const ALL = { packages: PACKAGES, root: true };

describe("selectRootTestProjects", () => {
  it.each([
    ["no paths", ["run"], ALL],
    ["watch mode with no arguments", [], ALL],
    [
      "one package file",
      ["run", "apps/server/src/a.test.ts"],
      { packages: ["apps/server"], root: false },
    ],
    [
      "files in two packages",
      ["run", "apps/web/src/b.test.ts", "apps/server/src/a.test.ts"],
      { packages: ["apps/server", "apps/web"], root: false },
    ],
    [
      "a root-owned file",
      ["run", "packages/contracts/src/d.test.ts"],
      { packages: [], root: true },
    ],
    ["a package folder", ["run", "apps/server"], { packages: ["apps/server"], root: false }],
    [
      "a folder holding packages",
      ["run", "apps"],
      { packages: ["apps/desktop", "apps/server", "apps/web"], root: true },
    ],
    ["packages/", ["run", "packages/"], { packages: ["packages/client-runtime"], root: true }],
    ["native maps to desktop", ["run", "native"], { packages: ["apps/desktop"], root: true }],
    [
      "a kde-snap-shot file",
      ["run", "native/kde-snap-shot/e.test.ts"],
      { packages: ["apps/desktop"], root: false },
    ],
    ["the repo root", ["run", "."], ALL],
    ["a name filter", ["run", "a.test"], ALL],
    ["a path and a name filter", ["run", "apps/server/src/a.test.ts", "b.test"], ALL],
    ["a path outside the repo", ["run", "/elsewhere/g.test.ts"], ALL],
    [
      "--run instead of a command",
      ["--run", "apps/server/src/a.test.ts"],
      { packages: ["apps/server"], root: false },
    ],
    [
      "boolean flags before a path",
      ["run", "--passWithNoTests", "--no-isolate", "apps/server/src/a.test.ts"],
      { packages: ["apps/server"], root: false },
    ],
    ["--config's value is not a path", ["run", "--config", "vite.config.ts"], ALL],
    ["-c's value is not a path", ["run", "-c", "vite.config.ts"], ALL],
    [
      "--config before a path",
      ["run", "--config", "vite.config.ts", "apps/web/src/b.test.ts"],
      { packages: ["apps/web"], root: false },
    ],
    ["--outputFile's value is not a path", ["run", "--outputFile", "report.json"], ALL],
    ["--outputFile.json's value is not a path", ["run", "--outputFile.json", "report.json"], ALL],
    [
      "-t's value is not a path",
      ["run", "-t", "apps/server", "apps/web/src/b.test.ts"],
      { packages: ["apps/web"], root: false },
    ],
    [
      "--flag=value",
      ["run", "--outputFile=report.json", "apps/server"],
      { packages: ["apps/server"], root: false },
    ],
    ["--dir", ["run", "--dir", "apps/server", "apps/server/src/a.test.ts"], ALL],
    ["--project", ["run", "--project", "unit", "apps/web/src/b.test.ts"], ALL],
    ["--project=", ["run", "--project=unit", "apps/web/src/b.test.ts"], ALL],
    ["an unknown flag before a path", ["run", "--someFlag", "apps/server/src/a.test.ts"], ALL],
    ["related", ["related", "apps/server/src/a.test.ts"], ALL],
    ["list", ["list", "apps/server/src/a.test.ts"], ALL],
  ] as const)("%s", (_name, args, expected) => {
    expect(select(args)).toEqual(expected);
  });

  it("resolves paths against the working directory", () => {
    expect(select(["run", "src/a.test.ts"], "/repo/apps/server")).toEqual({
      packages: ["apps/server"],
      root: false,
    });
  });

  it("keeps every project when another tool loads the config", () => {
    expect(
      selectRootTestProjects({
        argv: ["/bin/node", "/repo/node_modules/vite-plus/bin/vp", "lint", "apps/server"],
        repoRoot: ROOT,
        cwd: ROOT,
        packages: PACKAGES,
        aliases: {},
        exists: (path) => EXISTING.has(path),
      }),
    ).toEqual(ALL);
  });
});
