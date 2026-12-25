import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { type KeybindingRule, KeybindingsConfig } from "@t3tools/contracts/keybindings";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerConfig from "./config.ts";
import * as Keybindings from "./keybindings.ts";

const ConfigJson = Schema.fromJsonString(KeybindingsConfig);
const encodeConfig = Schema.encodeEffect(ConfigJson);
const decodeConfig = Schema.decodeEffect(ConfigJson);
const RECENT_DEFAULTS: ReadonlyArray<KeybindingRule> = [
  { key: "ctrl+tab", command: "thread.recent.next", when: "isDesktop" },
  { key: "ctrl+shift+tab", command: "thread.recent.previous", when: "isDesktop" },
];

/** The Ctrl+Tab rules a saved config holds after the server starts. */
const tabRulesAfterStartup = Effect.fn(function* (saved: ReadonlyArray<KeybindingRule> | null) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { keybindingsConfigPath } = yield* ServerConfig.ServerConfig;
  if (saved !== null) {
    yield* fs.makeDirectory(path.dirname(keybindingsConfigPath), { recursive: true });
    yield* fs.writeFileString(keybindingsConfigPath, yield* encodeConfig(saved));
  }
  yield* (yield* Keybindings.Keybindings).syncDefaultKeybindingsOnStartup;
  const config = yield* decodeConfig(yield* fs.readFileString(keybindingsConfigPath));
  return config.filter((rule) => rule.key.endsWith("+tab"));
});

const layerKeybindings = () =>
  Keybindings.layer.pipe(
    Layer.provideMerge(
      Layer.fresh(ServerConfig.layerTest(process.cwd(), { prefix: "upcomputer-keybindings-" })),
    ),
  );

const NEXT: KeybindingRule = { key: "mod+shift+]", command: "thread.next" };
const PREVIOUS: KeybindingRule = { key: "mod+shift+[", command: "thread.previous" };
const OWN: ReadonlyArray<KeybindingRule> = [
  { key: "ctrl+tab", command: "thread.next", when: "isDesktop" },
  { key: "ctrl+shift+tab", command: "thread.previous", when: "isDesktop" },
];

it.layer(NodeServices.layer)("Ctrl+Tab goes through recent threads", (it) => {
  it.effect.each<{
    readonly name: string;
    readonly saved: ReadonlyArray<KeybindingRule> | null;
    readonly expected: ReadonlyArray<KeybindingRule>;
  }>([
    { name: "in a new home", saved: null, expected: RECENT_DEFAULTS },
    {
      name: "in a home that saved those defaults",
      saved: [NEXT, PREVIOUS, ...RECENT_DEFAULTS],
      expected: RECENT_DEFAULTS,
    },
    {
      name: "in an older home without them",
      saved: [NEXT, PREVIOUS],
      expected: RECENT_DEFAULTS,
    },
    {
      name: "unless the user chose the sidebar order",
      saved: [NEXT, PREVIOUS, ...OWN],
      expected: OWN,
    },
  ])("$name", ({ saved, expected }) =>
    Effect.gen(function* () {
      assert.deepEqual(yield* tabRulesAfterStartup(saved), expected);
    }).pipe(Effect.provide(layerKeybindings())),
  );
});
