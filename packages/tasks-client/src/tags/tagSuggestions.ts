import { TASK_TAG_NONE } from "@t3tools/tasks-contracts/v1";

/**
 * The tag that hands a task to a bot, `bot:<agent id>`. It is internal, so people see the bot's
 * name instead.
 */
const BOT_TAG_PREFIX = "bot:bot:";
const botOfTag = <A extends { readonly id: string }>(tag: string, agents: readonly A[]) =>
  tag.startsWith("bot:") ? agents.find((agent) => tag === `bot:${agent.id}`) : undefined;

export const isBotTag = (tag: string) => tag.startsWith(BOT_TAG_PREFIX);

/** A tag as people read it: a bot's own tag is the bot's name, or `unknownBot` if it is not known. */
export function tagLabel(
  tag: string,
  agents: ReadonlyArray<{ readonly id: string; readonly name: string }>,
  unknownBot: string,
): string {
  return botOfTag(tag, agents)?.name ?? (isBotTag(tag) ? unknownBot : tag);
}

export interface TagSuggestion {
  readonly tag: string;
  /** What to show: the tag, or the bot's name for a bot's own tag. */
  readonly label: string;
  /** The agents that start on this tag, by name; empty for a bot's tag and a tag tasks already use. */
  readonly agents: readonly string[];
}

/**
 * Tags to offer while adding one to a task: the trigger tags of the enabled,
 * unarchived agents serving its project, labelled with those agents' names, then tags
 * other tasks use. A bot's own tag goes by the bot's name, and is left out when the bot cannot
 * take the task. Tags the task has are left out; `query` matches a label or an agent's name.
 */
export function tagSuggestions(input: {
  readonly query: string;
  readonly taskTags: readonly string[];
  readonly projectId: string | null;
  readonly agents: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly enabled: boolean;
    readonly archivedAt?: string | null;
    readonly projectId: string | null;
    readonly startTags: readonly string[];
  }>;
  readonly knownTags: readonly string[];
}): TagSuggestion[] {
  const has = new Set(input.taskTags);
  const agentsByTag = new Map<string, string[]>();
  for (const agent of input.agents) {
    if (
      !agent.enabled ||
      agent.archivedAt != null ||
      (agent.projectId !== null && agent.projectId !== input.projectId)
    )
      continue;
    for (const tag of agent.startTags)
      agentsByTag.set(tag, [...(agentsByTag.get(tag) ?? []), agent.name]);
  }
  const query = input.query.trim().toLocaleLowerCase();
  const matches = (suggestion: TagSuggestion) =>
    [suggestion.label, ...suggestion.agents].some((text) =>
      text.toLocaleLowerCase().includes(query),
    );
  // Copies sorted in place: Hermes on the phone has no toSorted.
  const triggers = [...agentsByTag]
    .map(([tag, agents]) => {
      const bot = botOfTag(tag, input.agents);
      return bot === undefined
        ? { tag, label: tag, agents: [...agents].sort((a, b) => a.localeCompare(b)) }
        : { tag, label: bot.name, agents: [] };
    })
    .sort((left, right) => left.label.localeCompare(right.label));
  const known = [...new Set(input.knownTags)]
    .filter((tag) => !agentsByTag.has(tag) && !isBotTag(tag))
    .sort((left, right) => left.localeCompare(right))
    .map((tag) => ({ tag, label: tag, agents: [] }));
  return [...triggers, ...known].filter(
    (suggestion) => !has.has(suggestion.tag) && matches(suggestion),
  );
}

/** What typed text adds: the bot whose name it is, unless a tag reads the same, else the text. */
export function typedTag(text: string, suggestions: readonly TagSuggestion[]): string {
  const typed = text.trim();
  if (suggestions.some((suggestion) => suggestion.tag === typed)) return typed;
  return suggestions.find((suggestion) => suggestion.label === typed)?.tag ?? typed;
}

/** Splits typed list text on commas and new lines, trimmed, without blanks or repeats. */
export function splitListInput(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter((part, index, parts) => part.length > 0 && parts.indexOf(part) === index);
}

/** The tags after adding typed text to them; null when it adds none. */
export function tagsWithAdded(tags: readonly string[], text: string): string[] | null {
  const added = splitListInput(text).filter((tag) => !tags.includes(tag));
  return added.length > 0 ? [...tags, ...added] : null;
}

/** Tags an enabled, unarchived agent starts on; the desktop's table renders them dimmer. */
export function agentTriggerTags(
  agents: ReadonlyArray<{
    readonly enabled: boolean;
    readonly archivedAt?: string | null;
    readonly startTags: ReadonlyArray<string>;
  }>,
): ReadonlySet<string> {
  return new Set(
    agents.flatMap((agent) => (agent.enabled && agent.archivedAt == null ? agent.startTags : [])),
  );
}

/**
 * The Tags filter's choices, A to Z: the tags tasks were seen with, the ones an agent starts on,
 * which no loaded task may have yet, and the ones chosen.
 */
export function tagFilterOptions(input: {
  readonly taskTags: readonly string[];
  readonly agents: Parameters<typeof agentTriggerTags>[0];
  readonly chosen: readonly string[];
}): string[] {
  return [...new Set([...input.taskTags, ...agentTriggerTags(input.agents), ...input.chosen])]
    .filter((tag) => tag !== TASK_TAG_NONE)
    .sort((left, right) => left.localeCompare(right));
}
