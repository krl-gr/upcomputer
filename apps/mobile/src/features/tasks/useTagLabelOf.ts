import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { tagLabel } from "@t3tools/tasks-client/tags/tagSuggestions";
import { useGT } from "gt-react-native";

import { useComposerBots } from "../bots/botsData";

/** One computer's task tags as people read them: a bot's own tag is the bot's name. */
export function useTagLabelOf(environmentId: EnvironmentId | null): (tag: string) => string {
  const gt = useGT();
  const agents = useComposerBots(environmentId).map((bot) => bot.agent);
  return (tag) => tagLabel(tag, agents, gt`Bot`);
}
