import * as Schema from "effect/Schema";
import { assert, test } from "vite-plus/test";

import { BotAppearance, botPortraitIds, defaultBotPortrait, newBotAppearance } from "./bots.ts";

const decodeAppearance = Schema.decodeUnknownSync(BotAppearance);

test("a bot without a picked portrait keeps the one its id derives", () => {
  // Pinned so a reordered catalog cannot change the faces of existing bots.
  assert.equal(defaultBotPortrait("bot:alpha"), "rembrandt");
  assert.equal(defaultBotPortrait("bot:3f2a9c1e-7d4b-4e8a-9c2f-1a2b3c4d5e6f"), "son-of-man");
  const derived = new Set(
    Array.from({ length: 400 }, (_, index) => defaultBotPortrait(`bot:${index}`)),
  );
  assert.equal(derived.size, botPortraitIds.length);
});

test("appearance decodes with or without a portrait, but not an unknown one", () => {
  const character = { shape: "capsule", color: "blue", accessory: "none" } as const;
  assert.deepStrictEqual(decodeAppearance(character), character);
  assert.deepStrictEqual(decodeAppearance({ ...character, portrait: "frida" }), {
    ...character,
    portrait: "frida",
  });
  assert.throws(() => decodeAppearance({ ...character, portrait: "unknown" }));
});

test("appearance decodes with or without a style, but not an unknown one", () => {
  const character = { shape: "capsule", color: "blue", accessory: "none" } as const;
  assert.deepStrictEqual(decodeAppearance({ ...character, style: "character" }), {
    ...character,
    style: "character",
  });
  assert.throws(() => decodeAppearance({ ...character, style: "unknown" }));
});

// Every choice the picker could make, not one lucky draw.
const newLooks = (bots: Parameters<typeof newBotAppearance>[0]) =>
  Array.from({ length: 200 }, (_, index) => newBotAppearance(bots, index / 200));

test("a new bot takes a shape and a color no bot has, never black, the bean or an accessory", () => {
  const looks = newLooks([
    { id: "a", appearance: { shape: "star", color: "red" } },
    { id: "b", appearance: { shape: "blob", color: "teal" } },
  ]);
  for (const look of looks) {
    assert.notInclude(["star", "blob", "bean"], look.shape);
    assert.notInclude(["red", "teal", "black"], look.color);
    assert.equal(look.accessory, "none");
  }
});

test("new bots in a row all differ, then reuse a shape and a color in a new pair", () => {
  const made: Array<{ id: string; appearance: BotAppearance }> = [];
  for (let index = 0; index < 22; index += 1) {
    made.push({ id: `bot:${index}`, appearance: newBotAppearance(made, 0.5) });
  }
  const first = made.slice(0, 11).map((bot) => bot.appearance);
  assert.equal(new Set(first.map((look) => look.shape)).size, 11);
  assert.equal(new Set(first.map((look) => look.color)).size, 11);
  const pairs = made.map(({ appearance }) => `${appearance.shape} ${appearance.color}`);
  assert.equal(new Set(pairs).size, 22);
});
