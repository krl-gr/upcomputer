import { assert, describe, it } from "@effect/vitest";

import {
  enableLinuxAccessibilityForComputerUse,
  resolveEarlyComputerUseEnabled,
} from "./UpcomputerLinuxAccessibility.ts";

const ownFile = "/home/user/.t3-test/userdata/computer-use.json";
const legacyFile = "/home/user/.t3-test/userdata/settings.json";
const disabled = JSON.stringify({ computerUse: { enabled: false } });

const input = (files: Record<string, string>, env: NodeJS.ProcessEnv = {}) => ({
  env: { T3CODE_HOME: "/home/user/.t3-test", ...env } as NodeJS.ProcessEnv,
  homeDirectory: "/home/user",
  joinPath: (first: string, ...segments: Array<string>) => [first, ...segments].join("/"),
  readFileString: (path: string) => {
    const contents = files[path];
    if (contents === undefined) throw new Error("missing");
    return contents;
  },
});

describe("resolveEarlyComputerUseEnabled", () => {
  it("is on by default, as on the server", () => {
    assert.isTrue(resolveEarlyComputerUseEnabled(input({})));
    assert.isTrue(
      resolveEarlyComputerUseEnabled(input({ [ownFile]: "{}", [legacyFile]: disabled })),
    );
    assert.isTrue(resolveEarlyComputerUseEnabled(input({ [ownFile]: "not json" })));
  });

  it("follows the server's file, falling back to the copy in settings.json", () => {
    assert.isFalse(resolveEarlyComputerUseEnabled(input({ [ownFile]: disabled })));
    assert.isFalse(resolveEarlyComputerUseEnabled(input({ [legacyFile]: disabled })));
  });

  it("reads the dev state dir in development", () => {
    const devFile = "/home/user/.upcomputer/dev/computer-use.json";
    const devEnv = { T3CODE_HOME: undefined, VITE_DEV_SERVER_URL: "http://localhost:5733" };
    assert.isFalse(resolveEarlyComputerUseEnabled(input({ [devFile]: disabled }, devEnv)));
    assert.isTrue(resolveEarlyComputerUseEnabled(input({ [devFile]: disabled })));
  });
});

describe("enableLinuxAccessibilityForComputerUse", () => {
  const run = (files: Record<string, string>, env: NodeJS.ProcessEnv = {}) => {
    const switches: Array<string> = [];
    const base = input(files, env);
    enableLinuxAccessibilityForComputerUse({
      ...base,
      appendSwitch: (name) => switches.push(name),
    });
    return { env: base.env, switches };
  };

  it("turns Chromium accessibility on while Computer Use is on", () => {
    const result = run({});
    assert.equal(result.env.ACCESSIBILITY_ENABLED, "1");
    assert.deepEqual(result.switches, ["force-renderer-accessibility"]);
  });

  it("does nothing when Computer Use is off or the user opted out", () => {
    for (const result of [run({ [ownFile]: disabled }), run({}, { ACCESSIBILITY_ENABLED: "0" })]) {
      assert.notEqual(result.env.ACCESSIBILITY_ENABLED, "1");
      assert.deepEqual(result.switches, []);
    }
  });
});
