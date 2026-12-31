import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { clearComposerRecipientMentions } from "@t3tools/tasks-client/composerRecipients";
import { type BotAppearance, defaultBotAppearance } from "@t3tools/tasks-contracts/v1";
import * as Equal from "effect/Equal";
import * as Atom from "effect/reactivity/Atom";

import { themeColorWithAlpha } from "../../lib/mobileTheme";
import { readBotChipImage } from "../../native/ProjectChipIconImages";
import type { SelectableMarkdownBot } from "../../native/SelectableMarkdownText.types";
import { useComposerBots } from "./botsData";

const NO_CHIPS: ReadonlyArray<SelectableMarkdownBot> = [];
// Keeps the face's place in the chip until its picture is drawn, so the text does not shift.
const BLANK_FACE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const botFacesAtom = Atom.family((looks: ReadonlyArray<BotAppearance>) =>
  Atom.make((get) => looks.map((look) => readBotChipImage(get, look) ?? BLANK_FACE)).pipe(
    Atom.withEquality(Equal.equals),
    Atom.withLabel("mobile-bot-chip-faces"),
  ),
);

/** The bots a text names with `@`, by the exact text that names them, each with its face. */
export function useBotChips(
  environmentId: EnvironmentId | null | undefined,
  text: string,
): ReadonlyArray<SelectableMarkdownBot> {
  const bots = useComposerBots(text.includes("@") ? (environmentId ?? null) : null);
  const named = new Map(
    clearComposerRecipientMentions(
      text,
      bots.map((bot) => ({ id: bot.agent.id, name: bot.agent.name, bot })),
    ).map(({ recipient, start, end }) => [text.slice(start, end), recipient.bot]),
  );
  const faces = useAtomValue(
    botFacesAtom(
      [...named.values()].map((bot) => bot.appearance ?? defaultBotAppearance(bot.agent.id)),
    ),
  );
  if (named.size === 0) return NO_CHIPS;
  return [...named].map(([source, bot], index) => ({
    source,
    label: bot.agent.name,
    threadId: bot.threadId,
    iconUri: faces[index] ?? BLANK_FACE,
  }));
}

/** The text with each bot by its name, where a row has no room for chips. */
export const botMentionsToPlainText = (text: string, bots: ReadonlyArray<SelectableMarkdownBot>) =>
  bots.reduce((plain, bot) => plain.replaceAll(bot.source, () => `@${bot.label}`), text);

/** The soft capsule behind a bot's name, from the color of the text around it. */
export const botChipFill = (textColor: string) => themeColorWithAlpha(textColor, 0.09);

/** The native editors read colors only as hex, with the opacity last. */
const nativeHex = (rgba: string) => {
  const channels = /^rgba\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)$/
    .exec(rgba)
    ?.slice(1)
    .map(Number);
  if (channels === undefined) return "";
  const [red = 0, green = 0, blue = 0, alpha = 0] = channels;
  return `#${[red, green, blue, alpha * 255]
    .map((channel) => Math.round(channel).toString(16).padStart(2, "0"))
    .join("")}`;
};

/** A bot in the native composer: its face and name on a capsule, in the color of the text. */
export const botComposerChip = (bot: SelectableMarkdownBot, textColor: string) => ({
  label: bot.label,
  accent: textColor,
  iconUri: bot.iconUri,
  tintsIcon: false,
  iconScale: 1.15,
  fill: nativeHex(botChipFill(textColor)),
});
