// oxlint-disable effecttsgo/node-builtin-import -- Suppressed before the Effect rules moved to Oxlint; kept as it was.
import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import { test } from "vite-plus/test";

import {
  COMPUTER_USE_SIDECAR_VERSION,
  computerUseSidecarExecutableRelativePath,
  resolveManagedComputerUseBinaryPath,
} from "./ManagedComputerUseSidecar.ts";

test("the installed package is the pinned version and ships every desktop target", () => {
  const require = NodeModule.createRequire(import.meta.url);
  const manifestPath = require.resolve("open-computer-use/package.json");
  NodeAssert.equal(require("open-computer-use/package.json").version, COMPUTER_USE_SIDECAR_VERSION);
  const packageRoot = NodePath.dirname(manifestPath);
  for (const platform of ["darwin", "linux", "win32"] as const) {
    for (const arch of ["arm64", "x64"] as const) {
      const executable = computerUseSidecarExecutableRelativePath({ platform, arch });
      NodeAssert.ok(
        NodeFS.statSync(NodePath.join(packageRoot, executable)).isFile(),
        `${platform}-${arch}: ${executable}`,
      );
    }
  }
});

test("managed sidecar maps every supported desktop target", () => {
  NodeAssert.equal(
    computerUseSidecarExecutableRelativePath({ platform: "darwin", arch: "arm64" }),
    NodePath.join("dist", "Open Computer Use.app", "Contents", "MacOS", "OpenComputerUse"),
  );
  NodeAssert.equal(
    computerUseSidecarExecutableRelativePath({ platform: "linux", arch: "x64" }),
    NodePath.join("dist", "linux", "amd64", "open-computer-use"),
  );
  NodeAssert.equal(
    computerUseSidecarExecutableRelativePath({ platform: "win32", arch: "arm64" }),
    NodePath.join("dist", "windows", "arm64", "open-computer-use.exe"),
  );
});

test("managed sidecar prefers an explicit environment override", () => {
  const binaryPath = resolveManagedComputerUseBinaryPath({
    platform: "linux",
    arch: "x64",
    moduleDirectory: "/app/server",
    packageRoot: "/app/package",
    env: { UPCOMPUTER_COMPUTER_USE_BINARY_PATH: "/opt/upcomputer/ocu" },
    exists: (candidate) => candidate === "/opt/upcomputer/ocu",
  });
  NodeAssert.equal(binaryPath, "/opt/upcomputer/ocu");
});

test("a custom backend path remains available for development", () => {
  NodeAssert.equal(
    resolveManagedComputerUseBinaryPath({ configuredPath: "/tmp/custom-computer-use" }),
    "/tmp/custom-computer-use",
  );
});

test("packaged Electron resolves native binaries from app.asar.unpacked", () => {
  const moduleDirectory = NodePath.join(
    "/Applications",
    "Up.computer.app",
    "Contents",
    "Resources",
    "app.asar",
    "apps",
    "server",
    "dist",
  );
  const expected = NodePath.join(
    "/Applications",
    "Up.computer.app",
    "Contents",
    "Resources",
    "app.asar.unpacked",
    "apps",
    "server",
    "dist",
    "sidecars",
    "open-computer-use",
    "dist",
    "Open Computer Use.app",
    "Contents",
    "MacOS",
    "OpenComputerUse",
  );
  NodeAssert.equal(
    resolveManagedComputerUseBinaryPath({
      platform: "darwin",
      arch: "arm64",
      moduleDirectory,
      packageRoot: "/missing",
      env: {},
      exists: (candidate) => candidate === expected,
    }),
    expected,
  );
});

test("the public desktop build resolves the installed package from app.asar.unpacked", () => {
  const resources = NodePath.join("/Applications", "Up.computer.app", "Contents", "Resources");
  const expected = NodePath.join(
    resources,
    "app.asar.unpacked",
    "node_modules",
    "open-computer-use",
    "dist",
    "linux",
    "amd64",
    "open-computer-use",
  );
  NodeAssert.equal(
    resolveManagedComputerUseBinaryPath({
      platform: "linux",
      arch: "x64",
      moduleDirectory: NodePath.join(resources, "app.asar", "apps", "server", "dist"),
      packageRoot: NodePath.join(resources, "app.asar", "node_modules", "open-computer-use"),
      env: {},
      exists: (candidate) => candidate === expected,
    }),
    expected,
  );
});

test("the Windows server resolves the installed package from server.asar.unpacked", () => {
  const resources = NodePath.join("/Programs", "upcomputer", "resources");
  const expected = NodePath.join(
    resources,
    "server.asar.unpacked",
    "node_modules",
    "open-computer-use",
    "dist",
    "windows",
    "amd64",
    "open-computer-use.exe",
  );
  NodeAssert.equal(
    resolveManagedComputerUseBinaryPath({
      platform: "win32",
      arch: "x64",
      moduleDirectory: NodePath.join(resources, "server.asar", "apps", "server", "dist"),
      packageRoot: NodePath.join(resources, "server.asar", "node_modules", "open-computer-use"),
      env: {},
      // Electron's asar-aware fs also reports the archived copy as present.
      exists: (candidate) =>
        candidate === expected ||
        candidate === expected.replace("server.asar.unpacked", "server.asar"),
    }),
    expected,
  );
});
