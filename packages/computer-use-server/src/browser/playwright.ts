import * as NodeModule from "node:module";

const requirePlaywright = NodeModule.createRequire(import.meta.url);

/** The standalone server may not import Playwright: it needs its files on disk, so require it, as ServerBrowserContexts.ts does. */
export const loadPlaywright = () =>
  requirePlaywright("playwright-core") as typeof import("playwright-core");
