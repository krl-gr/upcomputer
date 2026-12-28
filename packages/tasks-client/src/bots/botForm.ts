import type { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import {
  AUTOMATIC_BOT_COLORS,
  AUTOMATIC_BOT_SHAPES,
  botAccessory,
  botAccessoryGroup,
  botAccessoryGroups,
  botAccessoryIds,
  withBotAccessory,
  type Bot,
  type BotAccessory,
  type BotAccessoryGroupId,
  type BotAppearance,
  type BotMemoryMode,
  type BotWriteInput,
  type TaskAgentId,
} from "@t3tools/tasks-contracts/v1";

/** What a new bot is told to do until the user writes its instructions. */
export const DEFAULT_BOT_INSTRUCTIONS =
  "Help the user, remember useful facts, and keep them informed about your work.";

/** The bot settings page's fields, as the desktop and the phone edit them. */
export interface BotForm {
  readonly id: TaskAgentId;
  /** The chat a new bot adopts; absent for a bot that gets a new chat. */
  readonly threadId?: ThreadId;
  readonly name: string;
  readonly appearance: BotAppearance;
  readonly instructions: string;
  readonly projectId: ProjectId | null;
  readonly selection: ModelSelection | undefined;
  readonly runtimeMode: RuntimeMode;
  readonly memoryMode: BotMemoryMode;
}

/** The save request for a form, or null while a required field is empty. */
export function botWriteInput(
  form: BotForm,
  saved?: Pick<Bot["agent"], "config">,
): BotWriteInput | null {
  if (
    form.name.trim() === "" ||
    form.instructions.trim() === "" ||
    form.selection === undefined ||
    form.projectId === null
  )
    return null;
  return {
    id: form.id,
    ...(form.threadId ? { threadId: form.threadId } : {}),
    projectId: form.projectId,
    // The bot lives in one project; its memory is global or that project's.
    allowedProjectIds: [form.projectId],
    name: form.name,
    appearance: form.appearance,
    memoryMode: form.memoryMode,
    config: {
      ...saved?.config,
      // Task agents require a role; bots describe themselves through instructions.
      role: saved?.config.role ?? "Personal assistant",
      instructions: form.instructions,
      modelSelection: form.selection,
      runtimeMode: form.runtimeMode,
    },
  };
}

const pick = <T>(values: ReadonlyArray<T>, random: () => number): T =>
  values[Math.min(values.length - 1, Math.floor(random() * values.length))]!;

/** Randomize appearance: any accessory, and any shape and color the app may pick. */
export function randomBotAppearance(random: () => number = Math.random): BotAppearance {
  return withBotAccessory(
    { shape: pick(AUTOMATIC_BOT_SHAPES, random), color: pick(AUTOMATIC_BOT_COLORS, random) },
    pick(botAccessoryIds, random),
  );
}

/**
 * The accessory picker: tabs of groups, and the open group's tiles after None. `opened` is the
 * group the last tab, tile or dice left open; null opens the group of what the bot wears, or
 * Classic for a bot that wears nothing.
 */
export function accessoryPicker(appearance: BotAppearance, opened: BotAccessoryGroupId | null) {
  const worn = botAccessory(appearance);
  const wornGroup = botAccessoryGroup(worn);
  const group = opened ?? wornGroup ?? "classic";
  // "none" is in no group, so it keeps the open one.
  const change = (next: BotAppearance) => ({
    appearance: next,
    opened: botAccessoryGroup(botAccessory(next)) ?? group,
  });
  return {
    worn,
    group,
    /** `holdsWorn` marks a group that is closed and has the accessory the bot wears. */
    tabs: botAccessoryGroups.map(({ id }) => ({ id, holdsWorn: id === wornGroup && id !== group })),
    accessories: [
      "none" as const,
      ...botAccessoryGroups.flatMap((entry) => (entry.id === group ? [...entry.accessories] : [])),
    ],
    wear: (accessory: BotAccessory) => change(withBotAccessory(appearance, accessory)),
    randomize: (random?: () => number) => change(randomBotAppearance(random)),
  };
}

/**
 * The bot's project as the settings form last saw it, the projects the form has sent since
 * then that the bot has not shown yet, and whether a save is running.
 */
export interface BotProjectSync {
  readonly saved: ProjectId | undefined;
  readonly sent: ReadonlyArray<ProjectId>;
  readonly saving: boolean;
}

/** Records a save starting; one that moves the bot to another project is remembered. */
export function botProjectSent(sync: BotProjectSync, projectId: ProjectId): BotProjectSync {
  // Against the last project sent, not the last one shown: a save sent back to the shown
  // project while another save is on its way still moves the bot.
  const moves = projectId !== (sync.sent.at(-1) ?? sync.saved);
  return { ...sync, sent: moves ? [...sync.sent, projectId] : sync.sent, saving: true };
}

/** Records a save ending. A refused one moved nothing, so no list will show it. */
export function botProjectSaveEnded(
  sync: BotProjectSync,
  projectId: ProjectId,
  succeeded: boolean,
): BotProjectSync {
  const refused = !succeeded && sync.sent.at(-1) === projectId;
  return { ...sync, sent: refused ? sync.sent.slice(0, -1) : sync.sent, saving: false };
}

/**
 * Takes in a newly loaded list. A move made elsewhere replaces an unchanged pick; the form's
 * own save coming back leaves the pick alone. A list arriving while no save runs may have been
 * fetched before the last save ended, so that save stays remembered until a list shows it.
 */
export function botProjectSynced(
  sync: BotProjectSync,
  current: ProjectId,
  picked: ProjectId | null,
): { readonly sync: BotProjectSync; readonly picked: ProjectId | null } {
  const changed = current !== sync.saved;
  const own = changed ? sync.sent.indexOf(current) : -1;
  const sent = own === -1 ? sync.sent : sync.sent.slice(own + 1);
  return {
    sync: {
      saved: current,
      sent: sync.saving ? sent : sent.at(-1) === current ? [] : sent.slice(-1),
      saving: sync.saving,
    },
    picked: changed && own === -1 && picked === sync.saved ? current : picked,
  };
}
