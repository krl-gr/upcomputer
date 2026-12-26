import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import type { T3CodeScan } from "@t3tools/contracts/t3CodeImport";
import { expect, it } from "vite-plus/test";

import { planClientSettings, t3CodeScan } from "./t3CodeImport.logic";

const imported = {
  fontSizeCode: DEFAULT_CLIENT_SETTINGS.fontSizeCode + 2,
  confirmThreadDelete: !DEFAULT_CLIENT_SETTINGS.confirmThreadDelete,
  timestampFormat: "from-a-later-version",
  notASetting: true,
};
const current = {
  ...DEFAULT_CLIENT_SETTINGS,
  fontSizeCode: DEFAULT_CLIENT_SETTINGS.fontSizeCode + 1,
};

it("brings over only what this client left untouched and can read", () => {
  expect(planClientSettings(imported, current)).toEqual({
    patch: { confirmThreadDelete: !DEFAULT_CLIENT_SETTINGS.confirmThreadDelete },
    counts: { changed: 2, keptHere: 1 },
  });
});

it("offers settings only when some can be added and the session may save them", () => {
  const scan: T3CodeScan = {
    kind: "found",
    data: {
      folder: "~/.t3/userdata",
      lastUsedAt: "2026-12-01T10:00:00.000Z",
      projects: [],
      settings: { changed: 1, keptHere: 1 },
      shortcuts: { changed: 2, keptHere: 2 },
      clientSettings: imported,
      importedAt: null,
    },
  };
  expect(t3CodeScan(scan, current, true)).toMatchObject({
    data: { settings: { changed: 3, keptHere: 2 }, shortcuts: null },
  });
  expect(t3CodeScan(scan, current, false)).toMatchObject({ data: { settings: null } });
});
