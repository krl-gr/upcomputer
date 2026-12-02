import { describe, expect, it } from "vite-plus/test";

import { serverRelative, shardWeights } from "./update-test-shard-weights.ts";

describe("serverRelative", () => {
  it.each([
    ["/home/runner/work/upcomputer/upcomputer/apps/server/src/a.test.ts", "src/a.test.ts"],
    ["C:\\a\\upcomputer\\apps\\server\\integration\\b.test.ts", "integration/b.test.ts"],
    ["/repo/apps/server/src/apps/server/c.test.ts", "src/apps/server/c.test.ts"],
    ["/repo/apps/web/src/a.test.ts", undefined],
    ["/repo/apps/server-other/src/a.test.ts", undefined],
    ["/repo/apps/server/../web/src/a.test.ts", undefined],
    ["src/a.test.ts", undefined],
  ])("%s", (name, expected) => {
    expect(serverRelative(name)).toBe(expected);
  });
});

describe("shardWeights", () => {
  const file = (name: string, seconds: number) => ({
    name: `/repo/apps/server/${name}`,
    startTime: 1_000,
    endTime: 1_000 + seconds * 1_000,
  });

  it("takes each file's median across reports and drops short and foreign files", () => {
    expect(
      shardWeights([
        { testResults: [file("src/b.test.ts", 10), file("src/a.test.ts", 2.04)] },
        { testResults: [file("src/b.test.ts", 30), file("src/fast.test.ts", 0.2)] },
        {
          testResults: [
            file("src/b.test.ts", 12),
            { name: "/repo/apps/web/src/w.test.ts", startTime: 0, endTime: 90_000 },
          ],
        },
      ]),
    ).toStrictEqual({ "src/a.test.ts": 2, "src/b.test.ts": 12 });
  });
});
