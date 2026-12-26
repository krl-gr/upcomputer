import {
  KeybindingRule,
  type ResolvedKeybindingRule,
  type ResolvedKeybindingsConfig,
} from "@t3tools/contracts/keybindings";
import type {
  ServerRemoveKeybindingInput,
  ServerUpsertKeybindingInput,
} from "@t3tools/contracts/server";
import {
  ClientSettingsSchema,
  DEFAULT_CLIENT_SETTINGS,
  DEFAULT_SERVER_SETTINGS,
  ServerSettings,
  type ClientSettings,
  type ServerSettingsPatch,
} from "@t3tools/contracts/settings";
import {
  defaultInstanceIdForDriver,
  ProviderInstanceConfig,
  ProviderInstanceId,
} from "@t3tools/contracts/providerInstance";
import { containsSecretReference } from "@t3tools/contracts/settingsSecretValue";
import type { T3CodeChangeCounts } from "@t3tools/contracts/t3CodeImport";
import { CLIENT_SETTINGS_FILE_NAME } from "@t3tools/shared/clientSettingsFile";
import {
  compileResolvedKeybindingRule,
  DEFAULT_KEYBINDINGS,
  extractKeybindingOverrides,
} from "@t3tools/shared/keybindings";
import { fromLenientJson } from "@t3tools/shared/schemaJson";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { providerSecretFields } from "../settingsSecrets.ts";

type JsonObject = Readonly<Record<string, unknown>>;

export interface T3CodeSettingsFiles {
  readonly server: JsonObject;
  readonly client: JsonObject;
  readonly keybindings: ReadonlyArray<KeybindingRule>;
}

const decodeObject = Schema.decodeUnknownOption(
  fromLenientJson(Schema.Record(Schema.String, Schema.Unknown)),
);
const decodeList = Schema.decodeUnknownOption(fromLenientJson(Schema.Array(Schema.Unknown)));
const decodeRule = Schema.decodeUnknownOption(KeybindingRule);
const decodeInstanceId = Schema.decodeUnknownOption(ProviderInstanceId);
const decodeInstance = Schema.decodeUnknownOption(ProviderInstanceConfig);
const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A file that is missing or damaged counts as unchanged settings. */
export const readSettingsFiles = Effect.fn("T3CodeImport.readSettingsFiles")(function* (
  userdata: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const read = (name: string) =>
    fs.readFileString(path.join(userdata, name)).pipe(Effect.orElseSucceed(() => ""));
  const client = Option.getOrElse(
    decodeObject(yield* read(CLIENT_SETTINGS_FILE_NAME)),
    (): JsonObject => ({}),
  );
  return {
    server: Option.getOrElse(decodeObject(yield* read("settings.json")), (): JsonObject => ({})),
    client: isObject(client.settings) ? client.settings : client,
    keybindings: Option.getOrElse(decodeList(yield* read("keybindings.json")), () => []).flatMap(
      (entry) => Option.toArray(decodeRule(entry)),
    ),
  } satisfies T3CodeSettingsFiles;
});

/*
 * Both lists name what comes over. A setting added later stays in T3 Code until someone decides
 * that it is no credential, does not open this computer to others, and means the same here.
 */

const SERVER_SETTINGS = [
  "addProjectBaseDirectory",
  "autoResumeLimitedThreads",
  "autoUpdateProviders",
  "automaticGitFetchInterval",
  "backgroundCompactionEnabled",
  "branchNameInstructions",
  "branchNamePrefix",
  "branchNamingMode",
  "continueThreadsAfterServerUpdate",
  "defaultAutoPull",
  "defaultModelSelection",
  "defaultRuntimeMode",
  "defaultThreadEnvMode",
  "disabledSkills",
  "enableAgentBrowserAccess",
  "enableProviderUpdateChecks",
  "fallbackModelSelection",
  "fastWorktreeCheckout",
  "favorites",
  "ghqCloneLayout",
  "idleCompaction",
  "keepAwakeWhileAgentsWork",
  "newWorktreesStartFromOrigin",
  "promptSuggestionsEnabled",
  "providerModelPreferences",
  "pullRequestMergeMethod",
  "removeAgentCreditsOnMerge",
  "responseStreamingMode",
  "reviewGuideInstructions",
  "reviewGuideModelSelection",
  "reviewGuidesEnabled",
  "sidebarAutoSettleAfterDays",
  "sidebarAutoSettleKeepPullRequests",
  "sidebarAutoSettleOnMerge",
  "snoozeLimitedThreads",
  "snoozePresets",
  "sourceControlWriterModelSelection",
  "sourceControlWritingStyle",
  "speechProjectCustomWords",
  "textGenerationModelSelection",
  "threadTitleInstructions",
  "usageHistoryRetentionDays",
  "usageModelAliases",
  "usagePriceOverrides",
  "worktreeSubmodules",
] as const satisfies ReadonlyArray<keyof ServerSettings & keyof ServerSettingsPatch>;

const CLIENT_SETTINGS = [
  "appearanceContrast",
  "browserAutoShowFloatingPreview",
  "browserDefaultAppearance",
  "browserDefaultViewport",
  "browserDefaultZoomFactor",
  "browserLinkTarget",
  "browserSearchEngine",
  "browserCustomSearchUrl",
  "chatWidth",
  "composerRichTextEnabled",
  "confirmQuit",
  "confirmTerminalClose",
  "confirmThreadArchive",
  "confirmThreadDelete",
  "confirmThreadUnpin",
  "diffColorScheme",
  "diffFilesCollapsed",
  "diffIgnoreWhitespace",
  "diffLayout",
  "effortDisplay",
  "fileLinkOpenTarget",
  "followUpBehavior",
  "fontFamilyCode",
  "fontFamilyComposer",
  "fontFamilySans",
  "fontFamilyTerminal",
  "fontSizeCode",
  "fontSizeInterface",
  "fontSizePrompt",
  "fontSizeTerminal",
  "fontSmoothing",
  "glassOpacity",
  "inAppNotificationsEnabled",
  "language",
  "mathRenderingEnabled",
  "notificationMode",
  "notificationsOnlyWhenNeeded",
  "openThreadsAtLastUserMessage",
  "panelAnimationDurationMs",
  "persistComposerContextStrip",
  "pullRequestLinksOpenInApp",
  "screenReaderAnnouncements",
  "screenReaderWindowTitle",
  "sendShortcut",
  "sharedPanelWidth",
  "showSkillsInSlashMenu",
  "sideThreadOpenTarget",
  "sidebarProjectGroupingMode",
  "sidebarProjectSortOrder",
  "sidebarThreadSortOrder",
  "speechCustomWords",
  "speechLanguage",
  "timestampFormat",
  "toolCallVisibility",
  "usageLimitsShowUsed",
  "voiceShortcutMode",
  "wordWrap",
] as const satisfies ReadonlyArray<keyof ClientSettings>;

/** T3 Code's own defaults where they differ from ours. Its files can spell defaults out. */
const T3_CODE_DEFAULTS: JsonObject = {
  branchNamePrefix: "t3",
  fileLinkOpenTarget: "dialog",
  fontSizeCode: 13,
};

const isUnset = (value: unknown, fallback: unknown) =>
  value === undefined ||
  value === null ||
  Equal.equals(value, fallback) ||
  (Array.isArray(value) && value.length === 0) ||
  (isObject(value) && Equal.equals(value, {}));

function changedValue(raw: JsonObject, key: string, field: Schema.Top, fallback: unknown) {
  if (!Object.hasOwn(raw, key)) return undefined;
  const value = Option.getOrUndefined(
    Schema.decodeUnknownOption(field as Schema.Codec<unknown>)(raw[key]),
  );
  return isUnset(value, fallback) || Equal.equals(value, T3_CODE_DEFAULTS[key]) ? undefined : value;
}

/** What T3 Code changed, is still untouched here, and differs. */
export function planServerSettings(raw: JsonObject, current: ServerSettings) {
  const patch: Record<string, unknown> = {};
  let changed = 0;
  let keptHere = 0;
  for (const key of SERVER_SETTINGS) {
    const value = changedValue(raw, key, ServerSettings.fields[key], DEFAULT_SERVER_SETTINGS[key]);
    if (value === undefined || Equal.equals(value, current[key])) continue;
    changed += 1;
    if (isUnset(current[key], DEFAULT_SERVER_SETTINGS[key])) patch[key] = value;
    else keptHere += 1;
  }
  const added = Object.entries(importedInstances(raw)).filter(
    ([id]) => !Object.hasOwn(current.providerInstances, id),
  );
  if (added.length > 0) {
    changed += 1;
    patch.providerInstances = { ...current.providerInstances, ...Object.fromEntries(added) };
  }
  return { patch: patch as ServerSettingsPatch, counts: { changed, keptHere } };
}

/** Whatever reads like a credential stays behind, also where no schema marks it as one. */
const CREDENTIAL_NAME = /key|token|secret|password|credential|auth|header|cookie/i;
const CREDENTIAL_VALUE =
  /\b(?:sk-|gh[pousr]_|github_pat_|glpat-|xox[abprs]-|AIza|AKIA)[\w-]{8,}|:\/\/[^\s/@]+@/;
/** These name a way to sign in. */
const SIGN_IN_METHODS = new Set(["authMethod", "authMethodId"]);
/** Command lines, where a credential's name is part of the text. */
const ARGUMENTS = new Set(["launchArgs", "commandArgs"]);

function isCredential(field: string, value: unknown) {
  const text = JSON.stringify(value) ?? "";
  return (
    (CREDENTIAL_NAME.test(field) && !SIGN_IN_METHODS.has(field)) ||
    (ARGUMENTS.has(field) && CREDENTIAL_NAME.test(text)) ||
    CREDENTIAL_VALUE.test(text) ||
    containsSecretReference(value)
  );
}

/**
 * T3 Code's provider instances without their environment, credentials and usage answers. What stays
 * behind can choose the account or the gateway, so an instance that lost any of it arrives turned
 * off instead of running as another account. A driver's default instance is then left out, because
 * turned off it would take away the one that works here.
 */
export function importedInstances(raw: JsonObject): Record<string, ProviderInstanceConfig> {
  if (!isObject(raw.providerInstances)) return {};
  return Object.fromEntries(
    Object.entries(raw.providerInstances).flatMap(([key, entry]) => {
      const id = Option.getOrUndefined(decodeInstanceId(key));
      if (id === undefined || !isObject(entry)) return [];
      const { environment, usageAccess: _usageAccess, config, ...rest } = entry;
      const instance = Option.getOrUndefined(decodeInstance(rest));
      if (instance === undefined) return [];
      const secrets = providerSecretFields.get(instance.driver);
      // A driver this build does not know may keep a credential under any name.
      const fields = isObject(config)
        ? Object.entries(config).filter(([, value]) => !isUnset(value, ""))
        : [];
      const kept = fields.filter(
        ([field, value]) =>
          secrets !== undefined && !secrets.includes(field) && !isCredential(field, value),
      );
      const incomplete = !isUnset(environment, "") || kept.length < fields.length;
      if (incomplete && id === defaultInstanceIdForDriver(instance.driver)) return [];
      return [
        [
          id,
          {
            ...instance,
            ...(kept.length === 0 ? {} : { config: Object.fromEntries(kept) }),
            ...(incomplete ? { enabled: false } : {}),
          },
        ],
      ];
    }),
  );
}

/** The settings each client keeps for itself, for the client to compare with its own. */
export function changedClientSettings(raw: JsonObject): JsonObject {
  return Object.fromEntries(
    CLIENT_SETTINGS.flatMap((key) => {
      const field = ClientSettingsSchema.fields[key];
      const value = changedValue(raw, key, field, DEFAULT_CLIENT_SETTINGS[key]);
      return value === undefined ? [] : [[key, raw[key]]];
    }),
  );
}

/** Defaults of T3 Code that this build replaced; T3 Code writes them into its file. */
const REPLACED_DEFAULTS: ReadonlyArray<KeybindingRule> = [
  { key: "ctrl+tab", command: "thread.next", when: "isDesktop" },
  { key: "ctrl+shift+tab", command: "thread.previous", when: "isDesktop" },
  { key: "mod+shift+3", command: "usage.period.month", when: "usagePageOpen" },
  { key: "mod+shift+4", command: "usage.period.quarter", when: "usagePageOpen" },
];

const shortcutKey = ({ shortcut, whenAst }: ResolvedKeybindingRule) =>
  JSON.stringify([shortcut, whenAst ?? null]);
const bindingKey = (binding: ResolvedKeybindingRule) =>
  `${binding.command} ${shortcutKey(binding)}`;

/** Each rule with its parsed form, without the ones that do not parse. */
const resolveRules = (rules: ReadonlyArray<KeybindingRule>) =>
  rules.flatMap((rule) => {
    const resolved = compileResolvedKeybindingRule(rule);
    return resolved === null ? [] : [{ rule, resolved }];
  });

type KeybindingChange =
  | { readonly type: "set"; readonly rule: ServerUpsertKeybindingInput }
  | { readonly type: "remove"; readonly rule: ServerRemoveKeybindingInput };

/** The shortcuts changed in T3 Code whose command and keys are both still untouched here. */
export function planShortcuts(input: {
  readonly rules: ReadonlyArray<KeybindingRule>;
  readonly current: ResolvedKeybindingsConfig;
  readonly isCommandShown: (command: string) => boolean;
}): {
  readonly changes: ReadonlyArray<KeybindingChange>;
  readonly counts: T3CodeChangeCounts;
} {
  const customized = extractKeybindingOverrides(input.current);
  const customCommands = new Set<string>(customized.map(({ command }) => command));
  const customShortcuts = new Set(customized.map(shortcutKey));
  const defaults = resolveRules(DEFAULT_KEYBINDINGS);
  const known = new Set(
    [
      ...input.current,
      ...defaults.map(({ resolved }) => resolved),
      ...resolveRules(REPLACED_DEFAULTS).map(({ resolved }) => resolved),
    ].map(bindingKey),
  );
  const rules = resolveRules(input.rules).filter(({ rule }) => input.isCommandShown(rule.command));
  const changes: Array<KeybindingChange> = [];
  let changed = 0;
  let keptHere = 0;
  for (const command of new Set(rules.map(({ rule }) => rule.command))) {
    const saved = rules.filter(({ rule }) => rule.command === command);
    const custom = saved.filter(({ resolved }) => !known.has(bindingKey(resolved)));
    const free = customCommands.has(command)
      ? []
      : custom.filter(({ resolved }) => !customShortcuts.has(shortcutKey(resolved)));
    changed += custom.length;
    keptHere += custom.length - free.length;
    if (free.length === 0) continue;
    // A command's saved shortcuts replace its defaults, so the ones T3 Code no longer had go too.
    const savedKeys = new Set(saved.map(({ resolved }) => bindingKey(resolved)));
    const dropped = defaults.filter(
      ({ rule, resolved }) => rule.command === command && !savedKeys.has(bindingKey(resolved)),
    );
    for (const [index, { rule }] of free.entries()) {
      const replace = dropped[index]?.rule;
      changes.push({ type: "set", rule: replace === undefined ? rule : { ...rule, replace } });
    }
    for (const { rule } of dropped.slice(free.length)) changes.push({ type: "remove", rule });
  }
  return { changes, counts: { changed, keptHere } };
}
