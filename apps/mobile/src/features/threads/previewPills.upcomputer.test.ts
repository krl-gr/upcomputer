import { expect, it } from "vite-plus/test";

import { createPreviewPillsSwitch, previewPillSources } from "./previewPills.logic";

it("hides both preview pills until the phone's switch is on, and keeps the choice", () => {
  const stored = new Map<string, string>();
  const storage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => {
      stored.set(key, value);
    },
  };
  const sources = (pills: ReturnType<typeof createPreviewPillsSwitch>) =>
    previewPillSources(pills.read(), { devices: true, browser: true });

  const pills = createPreviewPillsSwitch(storage);
  expect(sources(pills)).toEqual({ devices: false, browser: false });
  pills.set(true);
  expect(sources(pills)).toEqual({ devices: true, browser: true });

  // A new switch over the same storage is the app started again.
  const restarted = createPreviewPillsSwitch(storage);
  expect(sources(restarted)).toEqual({ devices: true, browser: true });
  restarted.set(false);
  expect(sources(createPreviewPillsSwitch(storage))).toEqual({ devices: false, browser: false });
});
