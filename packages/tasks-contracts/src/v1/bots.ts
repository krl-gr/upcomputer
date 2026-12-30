import {
  EnvironmentId,
  IsoDateTime,
  MessageId,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
} from "@t3tools/contracts/baseSchemas";
import { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInteractionMode, RuntimeMode } from "@t3tools/contracts/providerPolicy";
import * as Schema from "effect/Schema";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import { TaskAgent, TaskAgentConfig, TaskAgentId } from "./agents.ts";
import { TaskError, TaskResponse } from "./tasks.ts";

const botColorIds = [
  "gray",
  "blue",
  "orange",
  "black",
  "green",
  "brown",
  "purple",
  "red",
  "teal",
  "yellow",
  "coral",
  "navy",
] as const;

// Keep this order stable: bots that never picked a portrait derive theirs from their id.
export const botPortraitIds = [
  "vermeer-girl",
  "leonardo",
  "mona-lisa",
  "venus",
  "rembrandt",
  "beethoven",
  "ada",
  "socrates",
  "frida",
  "van-gogh",
  "mozart",
  "newton",
  "shakespeare",
  "napoleon",
  "cleopatra",
  "athena",
  "the-scream",
  "american-gothic",
  "the-fifer",
  "son-of-man",
  "the-milkmaid",
  "lady-with-an-ermine",
  "girl-with-peaches",
  "the-blue-boy",
  "infanta",
  "the-swing",
  "the-astronomer",
  "the-sleeping-gypsy",
] as const;
export const BotPortraitId = Schema.Literals(botPortraitIds);
export type BotPortraitId = typeof BotPortraitId.Type;

/** The portrait of a bot that never picked one, an FNV-1a hash of its id. */
export const defaultBotPortrait = (id: string): BotPortraitId => {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return botPortraitIds[hash % botPortraitIds.length]!;
};

/**
 * The accessories every released client can decode. Never add to this list: those clients fail
 * their whole bot list on an id they do not know. New ones go in `accessoryFallbacks`.
 */
const wireAccessoryIds = [
  "none",
  "bowtie",
  "gentleman",
  "detective",
  "chef",
  "builder",
  "artist",
  "graduate",
  "cowboy",
  "wizard",
  "professor",
  "headphones",
  "crown",
  "pirate",
  "firefighter",
  "police",
  "nurse",
  "scientist",
  "pilot",
  "santa",
  "winter",
  "summer",
  "photographer",
  "bunny",
] as const;
type WireAccessory = (typeof wireAccessoryIds)[number];

/** Accessories added since, each with the closest one an older client can draw. */
const accessoryFallbacks = {
  "beanie-red": "winter",
  "beanie-mustard": "winter",
  "beanie-green": "winter",
  "beanie-plum": "winter",
  "beanie-blue": "winter",
  elf: "santa",
  snowman: "none",
  reindeer: "none",
  trapper: "winter",
  skier: "winter",
  fir: "none",
  cocoa: "none",
} as const satisfies Record<string, WireAccessory>;

export type BotAccessory = WireAccessory | keyof typeof accessoryFallbacks;

/** The accessory picker's groups and items, in order. "none" is in no group. */
export const botAccessoryGroups = [
  {
    id: "classic",
    accessories: [
      "bowtie",
      "gentleman",
      "detective",
      "chef",
      "builder",
      "artist",
      "graduate",
      "cowboy",
      "wizard",
      "professor",
      "headphones",
      "crown",
      "pirate",
      "firefighter",
      "police",
      "nurse",
      "scientist",
      "pilot",
      "summer",
      "photographer",
      "bunny",
    ],
  },
  {
    id: "winter",
    accessories: [
      "beanie-red",
      "beanie-mustard",
      "beanie-green",
      "beanie-plum",
      "beanie-blue",
      "winter",
      "santa",
      "elf",
      "snowman",
      "reindeer",
      "trapper",
      "skier",
      "fir",
      "cocoa",
    ],
  },
] as const satisfies ReadonlyArray<{
  readonly id: string;
  readonly accessories: ReadonlyArray<Exclude<BotAccessory, "none">>;
}>;
export type BotAccessoryGroupId = (typeof botAccessoryGroups)[number]["id"];

export const botAccessoryIds: ReadonlyArray<BotAccessory> = [
  ...wireAccessoryIds,
  ...(Object.keys(accessoryFallbacks) as Array<keyof typeof accessoryFallbacks>),
];

/** The group an accessory is in, or null for "none". Never saved, so items can change groups. */
export const botAccessoryGroup = (accessory: BotAccessory): BotAccessoryGroupId | null =>
  botAccessoryGroups.find((group) =>
    (group.accessories as ReadonlyArray<BotAccessory>).includes(accessory),
  )?.id ?? null;

export const BotAppearanceStyle = Schema.Literals(["portrait", "character"]);

export const BotAppearance = Schema.Struct({
  /** Which face the UI draws. Missing draws the portrait; both configs stay either way. */
  style: Schema.optional(BotAppearanceStyle),
  /** The picked portrait. Missing draws `defaultBotPortrait`. */
  portrait: Schema.optional(BotPortraitId),
  // The shape character, drawn when `style` is "character"; older clients always draw it.
  shape: Schema.Literals([
    "drop",
    "triangle",
    "cloud",
    "circle",
    "capsule",
    "peanut",
    "diamond",
    "bean",
    "dome",
    "squircle",
    "star",
    "blob",
  ]),
  color: Schema.Literals(botColorIds),
  /** The accessory for clients built before `accessoryId`. Read it with `botAccessory`. */
  accessory: Schema.Literals(wireAccessoryIds),
  /**
   * The accessory itself, plain text so an id a client does not know falls back to `accessory`
   * instead of failing its whole bot list. Write it with `withBotAccessory`.
   */
  accessoryId: Schema.optional(Schema.String),
});
export type BotAppearance = typeof BotAppearance.Type;

/** What the bot wears: `accessoryId`, or `accessory` when that is missing or not known here. */
export const botAccessory = (
  appearance: Pick<BotAppearance, "accessory" | "accessoryId">,
): BotAccessory =>
  botAccessoryIds.find((id) => id === appearance.accessoryId) ?? appearance.accessory;

/**
 * The look wearing `accessory`. It always names the accessory in `accessoryId` too, "none"
 * included: a save without that field comes from an older client.
 */
export const withBotAccessory = <Look extends Pick<BotAppearance, "shape" | "color">>(
  look: Look,
  accessory: BotAccessory,
) => ({
  ...look,
  accessory:
    accessory in accessoryFallbacks
      ? accessoryFallbacks[accessory as keyof typeof accessoryFallbacks]
      : (accessory as WireAccessory),
  accessoryId: accessory,
});

/** The look of a bot that never chose one: a capsule in a color derived from its id. */
export const defaultBotAppearance = (id: string): BotAppearance => ({
  shape: "capsule",
  color:
    botColorIds[
      [...id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0) % botColorIds.length
    ]!,
  accessory: "none",
});

/**
 * What the app may pick for a bot by itself. Black is lost in the dark sidebar and the bean draws
 * one eye on its edge, so only a person picks those.
 */
export const AUTOMATIC_BOT_SHAPES = BotAppearance.fields.shape.literals.filter(
  (shape) => shape !== "bean",
);
export const AUTOMATIC_BOT_COLORS = botColorIds.filter((color) => color !== "black");

/** The values used least often: the unused ones while there are any. */
function leastUsed<T>(values: ReadonlyArray<T>, used: ReadonlyArray<T>): ReadonlyArray<T> {
  const counts = values.map((value) => used.filter((other) => other === value).length);
  const least = Math.min(...counts);
  return values.filter((_, index) => counts[index] === least);
}

/**
 * The look a new bot starts with: a shape and a color the other `bots` have not taken, or the
 * least taken ones once all are, paired as no other bot is where that is possible. Accessories
 * are the person's own choice, so it has none. `roll` is from 0 up to 1.
 */
export function newBotAppearance(
  bots: ReadonlyArray<{
    readonly id: string;
    readonly appearance: Pick<BotAppearance, "shape" | "color"> | null | undefined;
  }>,
  roll: number,
): BotAppearance {
  const used = bots.map((bot) => bot.appearance ?? defaultBotAppearance(bot.id));
  const shapes = leastUsed(
    AUTOMATIC_BOT_SHAPES,
    used.map((look) => look.shape),
  );
  const colors = leastUsed(
    AUTOMATIC_BOT_COLORS,
    used.map((look) => look.color),
  );
  const pairs = shapes.flatMap((shape) => colors.map((color) => ({ shape, color })));
  const free = pairs.filter(
    (pair) => !used.some((look) => look.shape === pair.shape && look.color === pair.color),
  );
  const choices = free.length > 0 ? free : pairs;
  return { ...choices[Math.floor(roll * choices.length)]!, accessory: "none" };
}

/**
 * Who keeps the bot's memory. "agent": an agent with a memory of its own keeps it, and
 * Up.computer neither captures, sends nor offers memory tools; saved facts stay for a switch back.
 */
export const BotMemoryMode = Schema.Literals(["upcomputer", "agent"]);
export type BotMemoryMode = typeof BotMemoryMode.Type;

/** The last finished message of a bot's chat that the person or the bot wrote, for the bot's row. */
export const BotLastMessage = Schema.Struct({
  /** "user" is the person. Wakes, schedules and other agents' messages are left out. */
  role: Schema.Literals(["user", "assistant"]),
  /** The start of the message, as markdown. Empty when it is only attachments. */
  text: Schema.String,
  at: IsoDateTime,
});
export type BotLastMessage = typeof BotLastMessage.Type;

/** One linked computer a shared bot is on, or why it is not up to date there. */
export const BotSharedWith = Schema.Struct({
  environmentId: EnvironmentId,
  label: Schema.String,
  /** The bot's chat there; null until the computers have exchanged the bot. */
  threadId: Schema.NullOr(ThreadId),
  /** Absent when the last exchange worked, or none was tried since the server started. */
  problem: Schema.optional(Schema.Literals(["unreachable", "expired", "access", "outdated"])),
});
export type BotSharedWith = typeof BotSharedWith.Type;

export const Bot = Schema.Struct({
  agent: TaskAgent,
  /** Absent from older servers, which always keep the memory. */
  memoryMode: Schema.optional(BotMemoryMode),
  /** Missing or null draws `defaultBotAppearance` for older bots and servers. */
  appearance: Schema.optional(Schema.NullOr(BotAppearance)),
  threadId: ThreadId,
  /**
   * Whether the chat still runs on its previous model: a new one it could not take yet reaches
   * it when a turn ends and none is queued. Absent from older servers, which refuse such a change.
   */
  modelPending: Schema.optional(Schema.Boolean),
  projectId: ProjectId,
  allowedProjectIds: Schema.Array(ProjectId),
  latestTaskRun: Schema.optional(
    Schema.Struct({
      threadId: ThreadId,
      status: Schema.String,
      /** When the run ended; absent from older servers and while it runs. */
      completedAt: Schema.optional(Schema.NullOr(IsoDateTime)),
    }),
  ),
  /**
   * Threads of the active runs of tasks started from the bot's chat, by the bot itself or
   * by any agent; their approvals and questions show as the bot's. Absent from older servers.
   */
  activeTaskRunThreadIds: Schema.optional(Schema.Array(ThreadId)),
  /**
   * Whether the bot's chat has tasks, the ones its tasks menu lists (`threadTasks`), so the
   * sidebar can offer that menu once no run counts show. Absent from older servers.
   */
  chatHasTasks: Schema.optional(Schema.Boolean),
  /** Null for a chat without messages. Absent from older servers: the row is then one line. */
  lastMessage: Schema.optional(Schema.NullOr(BotLastMessage)),
  /**
   * The bot's open tasks: those with its tag that are not archived, Done or Cancelled. They
   * wait while the bot is archived. Absent from older servers.
   */
  openTaskCount: Schema.optional(Schema.Number),
  /**
   * The bot's place in the order its computer keeps, lowest first; the list comes sorted by it.
   * Null for a bot added since the last reorder, and for every bot until the first one. Absent
   * from older servers, which keep no order.
   */
  order: Schema.optional(Schema.NullOr(Schema.Number)),
  /** Whether linked computers keep a copy of the bot. Absent from older servers. */
  shared: Schema.optional(Schema.Boolean),
  /** The other computers a shared bot is on or should be on. */
  sharedWith: Schema.optional(Schema.Array(BotSharedWith)),
});
export type Bot = typeof Bot.Type;

export const BotWriteInput = Schema.Struct({
  id: TaskAgentId,
  threadId: Schema.optional(ThreadId),
  projectId: ProjectId,
  allowedProjectIds: Schema.Array(ProjectId),
  name: TrimmedNonEmptyString,
  config: TaskAgentConfig,
  /** Omitted preserves the saved style. Null clears it back to `defaultBotAppearance`. */
  appearance: Schema.optional(Schema.NullOr(BotAppearance)),
  /** Omitted keeps the saved mode; a new bot starts with "upcomputer". */
  memoryMode: Schema.optional(BotMemoryMode),
  /** Omitted keeps it as it is; a new bot starts on its computer only. */
  shared: Schema.optional(Schema.Boolean),
});
export type BotWriteInput = typeof BotWriteInput.Type;

/** A look as agents name it: `accessory` takes every accessory, with no older clients to serve. */
export const BotToolAppearance = Schema.Struct({
  style: BotAppearance.fields.style,
  portrait: BotAppearance.fields.portrait,
  shape: BotAppearance.fields.shape,
  color: BotAppearance.fields.color,
  accessory: Schema.Literals(botAccessoryIds),
});
export type BotToolAppearance = typeof BotToolAppearance.Type;

/** The bot_create and bot_update tools' settings; the model fields work as agent_create's. */
const BotToolFields = {
  projectId: Schema.optional(ProjectId),
  workspaceRoot: Schema.optional(TrimmedNonEmptyString),
  modelSelection: Schema.optional(ModelSelection),
  modelAlias: Schema.optional(TrimmedNonEmptyString),
  role: Schema.optional(TrimmedNonEmptyString),
  runtimeMode: Schema.optional(RuntimeMode),
  interactionMode: Schema.optional(ProviderInteractionMode),
  appearance: Schema.optional(Schema.NullOr(BotToolAppearance)),
  memoryMode: Schema.optional(BotMemoryMode),
  shared: Schema.optional(Schema.Boolean),
};

export const BotCreateInput = Schema.Struct({
  id: Schema.optional(TaskAgentId),
  name: TrimmedNonEmptyString,
  instructions: TrimmedNonEmptyString,
  ...BotToolFields,
});
export type BotCreateInput = typeof BotCreateInput.Type;

export const BotUpdateInput = Schema.Struct({
  id: TaskAgentId,
  name: Schema.optional(TrimmedNonEmptyString),
  instructions: Schema.optional(TrimmedNonEmptyString),
  ...BotToolFields,
  archived: Schema.optional(Schema.Boolean),
  /** Its place among the bots listed under Bots, from 1; past the last one is the end. */
  position: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
});
export type BotUpdateInput = typeof BotUpdateInput.Type;

export const BotOrderInput = Schema.Struct({
  /** The computer's bots, first to last. Bots left out follow in the order they were added. */
  agentIds: Schema.Array(TaskAgentId),
  /** Changes nothing once the computer has an order: a client offering the one it kept itself. */
  onlyIfUnset: Schema.optional(Schema.Boolean),
});
export type BotOrderInput = typeof BotOrderInput.Type;

export const BotMemory = Schema.Struct({
  id: TrimmedNonEmptyString,
  agentId: TaskAgentId,
  projectId: Schema.NullOr(ProjectId),
  text: TrimmedNonEmptyString.check(Schema.isMaxLength(2000)),
  source: TrimmedNonEmptyString.check(Schema.isMaxLength(500)),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
  /**
   * Who wrote the current text. The bot cannot change or forget a user's entry. Missing
   * (older servers) means the bot's.
   */
  owner: Schema.optional(Schema.Literals(["user", "bot"])),
});
export type BotMemory = typeof BotMemory.Type;

/** The size limit of the memory a bot turn shows the model, in characters of its JSON. */
export const BOT_MEMORY_CONTEXT_BUDGET = 11998;

/** One memory as a bot turn shows it to the model. The budget counts this JSON. */
export const botMemoryForModel = (entry: BotMemory) => ({
  id: entry.id,
  owner: entry.owner ?? "bot",
  text: entry.text,
  updatedAt: entry.updatedAt,
});

// JSON never needs a raw "<", so escaping it keeps memory text from closing the block's tag.
export const botMemoryData = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");

const memoryRank = (entry: BotMemory) => (entry.owner === "user" ? 0 : 1);

/**
 * The memories a bot turn sees: the user's, then the bot's, each newest first, and the ones
 * that fit the budget. A bot has one memory; an entry's `projectId` is no longer read. Server
 * and bot page both use it; an entry too large to fit is skipped, not the end of the selection.
 */
export function botMemoryContext(memories: ReadonlyArray<BotMemory>) {
  const entries = [...memories].sort(
    (a, b) =>
      memoryRank(a) - memoryRank(b) ||
      (a.updatedAt === b.updatedAt ? (a.id < b.id ? -1 : 1) : a.updatedAt < b.updatedAt ? 1 : -1),
  );
  const selected: Array<BotMemory> = [];
  // The opening bracket, then each entry with the comma or closing bracket after it.
  let size = 1;
  for (const entry of entries) {
    const added = botMemoryData(botMemoryForModel(entry)).length + 1;
    if (size + added > BOT_MEMORY_CONTEXT_BUDGET) continue;
    size += added;
    selected.push(entry);
  }
  return { entries, selected, used: selected.length === 0 ? 0 : size };
}
/** Suggested by a background task run; accepting writes `targetId` as an ordinary memory. */
export const BotMemoryProposal = Schema.Struct({
  ...BotMemory.fields,
  targetId: TrimmedNonEmptyString,
});
export type BotMemoryProposal = typeof BotMemoryProposal.Type;
export const BotMemoryWriteInput = Schema.Struct({
  agentId: TaskAgentId,
  id: TrimmedNonEmptyString,
  projectId: Schema.NullOr(ProjectId),
  text: BotMemory.fields.text,
  source: BotMemory.fields.source,
});
export type BotMemoryWriteInput = typeof BotMemoryWriteInput.Type;
/** The person's `@bot` message from `threadId`; the bot's reply comes back to that thread. */
export const BotMentionInput = Schema.Struct({
  agentId: TaskAgentId,
  threadId: ThreadId,
  messageId: MessageId,
  text: TrimmedNonEmptyString,
});
export type BotMentionInput = typeof BotMentionInput.Type;
export const BotMentionResult = Schema.Struct({
  /** False when the reply stays in the bot's chat, as for a chat the server has not created yet. */
  repliesHere: Schema.Boolean,
});
export type BotMentionResult = typeof BotMentionResult.Type;

export const BOTS_RPC_NAMESPACE = "upcomputer.bots.v1";
export const BOTS_RPC_METHODS = {
  list: `${BOTS_RPC_NAMESPACE}.list`,
  save: `${BOTS_RPC_NAMESPACE}.save`,
  remove: `${BOTS_RPC_NAMESPACE}.remove`,
  memory: `${BOTS_RPC_NAMESPACE}.memory`,
  remember: `${BOTS_RPC_NAMESPACE}.remember`,
  forget: `${BOTS_RPC_NAMESPACE}.forget`,
  proposals: `${BOTS_RPC_NAMESPACE}.proposals`,
  acceptProposal: `${BOTS_RPC_NAMESPACE}.acceptProposal`,
  rejectProposal: `${BOTS_RPC_NAMESPACE}.rejectProposal`,
  assign: `${BOTS_RPC_NAMESPACE}.assign`,
  extract: `${BOTS_RPC_NAMESPACE}.extract`,
  mention: `${BOTS_RPC_NAMESPACE}.mention`,
  setArchived: `${BOTS_RPC_NAMESPACE}.setArchived`,
  setOrder: `${BOTS_RPC_NAMESPACE}.setOrder`,
} as const;
const agentInput = Schema.Struct({ agentId: TaskAgentId });
const entryInput = Schema.Struct({ ...agentInput.fields, id: TrimmedNonEmptyString });
export const BotsRpcGroup = RpcGroup.make(
  Rpc.make(BOTS_RPC_METHODS.extract, {
    payload: Schema.Struct({ ...agentInput.fields, requestId: TrimmedNonEmptyString }),
    error: TaskError,
  }),
  Rpc.make(BOTS_RPC_METHODS.list, {
    payload: Schema.Struct({}),
    success: Schema.Array(Bot),
    error: TaskError,
  }),
  Rpc.make(BOTS_RPC_METHODS.save, { payload: BotWriteInput, success: Bot, error: TaskError }),
  Rpc.make(BOTS_RPC_METHODS.remove, { payload: agentInput, error: TaskError }),
  Rpc.make(BOTS_RPC_METHODS.setArchived, {
    payload: Schema.Struct({ ...agentInput.fields, archived: Schema.Boolean }),
    success: Bot,
    error: TaskError,
  }),
  Rpc.make(BOTS_RPC_METHODS.setOrder, { payload: BotOrderInput, error: TaskError }),
  Rpc.make(BOTS_RPC_METHODS.memory, {
    payload: agentInput,
    success: Schema.Array(BotMemory),
    error: TaskError,
  }),
  Rpc.make(BOTS_RPC_METHODS.remember, {
    payload: BotMemoryWriteInput,
    success: BotMemory,
    error: TaskError,
  }),
  Rpc.make(BOTS_RPC_METHODS.forget, { payload: entryInput, error: TaskError }),
  Rpc.make(BOTS_RPC_METHODS.proposals, {
    payload: agentInput,
    success: Schema.Array(BotMemoryProposal),
    error: TaskError,
  }),
  Rpc.make(BOTS_RPC_METHODS.acceptProposal, {
    payload: entryInput,
    success: BotMemory,
    error: TaskError,
  }),
  Rpc.make(BOTS_RPC_METHODS.rejectProposal, { payload: entryInput, error: TaskError }),
  Rpc.make(BOTS_RPC_METHODS.mention, {
    payload: BotMentionInput,
    success: BotMentionResult,
    error: TaskError,
  }),
  Rpc.make(BOTS_RPC_METHODS.assign, {
    payload: Schema.Struct({
      ...agentInput.fields,
      requestId: TrimmedNonEmptyString,
      title: TrimmedNonEmptyString,
      description: Schema.String,
    }),
    success: TaskResponse,
    error: TaskError,
  }),
);
