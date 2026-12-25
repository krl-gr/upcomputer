import type { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import {
  BotAppearance,
  type Bot,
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

/** Randomize appearance: any shape, color and accessory. */
export function randomBotAppearance(random: () => number = Math.random): BotAppearance {
  const { shape, color, accessory } = BotAppearance.fields;
  return {
    shape: pick(shape.literals, random),
    color: pick(color.literals, random),
    accessory: pick(accessory.literals, random),
  };
}

/** The values drawn least often in `used`: the unused ones while there are any. */
function leastUsed<T>(values: ReadonlyArray<T>, used: ReadonlyArray<T>): ReadonlyArray<T> {
  const counts = values.map((value) => used.filter((other) => other === value).length);
  const least = Math.min(...counts);
  return values.filter((_, index) => counts[index] === least);
}

/**
 * The look a new bot starts with: a shape and a color the bots in `used` have not taken, or the
 * least taken ones once all are, paired as no other bot is where that is possible. Accessories
 * are the person's own choice, so it has none.
 */
export function newBotAppearance(
  used: ReadonlyArray<Pick<BotAppearance, "shape" | "color">>,
  random: () => number = Math.random,
): BotAppearance {
  const { shape, color } = BotAppearance.fields;
  const shapes = leastUsed(
    shape.literals,
    used.map((look) => look.shape),
  );
  const colors = leastUsed(
    color.literals,
    used.map((look) => look.color),
  );
  const pairs = shapes.flatMap((shape) => colors.map((color) => ({ shape, color })));
  const free = pairs.filter(
    (pair) => !used.some((look) => look.shape === pair.shape && look.color === pair.color),
  );
  return { ...pick(free.length > 0 ? free : pairs, random), accessory: "none" };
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
