import "vite-plus/test/config";
import { defineConfig } from "vite-plus";

import { testWorkerLimit } from "../shared/src/testing/workerLimit.ts";

export default defineConfig({
  test: {
    // One run of several packages refuses projects with different worker limits.
    ...testWorkerLimit(),
    environment: "node",
    include: ["src/**/*.test.ts"],
    hookTimeout: 60_000,
    testTimeout: 60_000,
  },
});
