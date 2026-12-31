import type { ArtifactGuestSave } from "@t3tools/tasks-contracts/artifactGuestPage";
import { expect, it, vi } from "vite-plus/test";

import { createGuestSaves, type GuestSaveOutcome } from "./guestSaves.ts";

it("sends one save at a time, tries a lost one again, and never into the page after it", async () => {
  vi.useFakeTimers();
  using _timers = { [Symbol.dispose]: () => vi.useRealTimers() };
  const sent: Array<ArtifactGuestSave> = [];
  const answers: Array<(outcome: GuestSaveOutcome) => void> = [];
  const saves = createGuestSaves({
    send: (save) => {
      sent.push(save);
      return new Promise((resolve) => answers.push(resolve));
    },
  });
  // React mounts twice in development, so stopping must not be for good.
  saves.start()();
  saves.start();
  const answer = async (outcome: GuestSaveOutcome) => {
    answers.shift()!(outcome);
    await vi.runOnlyPendingTimersAsync();
  };

  saves.add(1, { a: 1 });
  saves.add(1, { b: 1 });
  saves.add(1, { b: 2 });
  expect(sent).toEqual([{ round: 1, patch: { a: 1 } }]);
  expect(saves.unsaved(1)).toEqual({ a: 1, b: 2 });
  await answer("retry");
  expect(sent[1]).toEqual({ round: 1, patch: { a: 1, b: 2 } });

  // The owner decided: what the old page still had must not reach the new one.
  saves.add(2, { c: 1 });
  expect(saves.unsaved(2)).toEqual({ c: 1 });
  await answer("retry");
  expect(sent[2]).toEqual({ round: 2, patch: { c: 1 } });
  saves.add(2, { d: 1 });
  expect(saves.take()).toEqual({ round: 2, patch: { c: 1, d: 1 } });
  await answer("saved");
  expect(sent).toHaveLength(3);
});
