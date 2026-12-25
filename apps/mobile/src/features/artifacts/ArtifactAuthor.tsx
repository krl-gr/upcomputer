import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ArtifactAuthor as Author, ArtifactKind } from "@t3tools/tasks-contracts/v1";
import { useGT, useMessages } from "gt-react-native";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { useNowMinuteMs } from "../../lib/clock";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { useComposerBots } from "../bots/botsData";
import { BotCharacter } from "../bots/character/BotCharacter";

/** What the kind looks like wherever an artifact has no picture. */
export const artifactKindIcon = (kind: ArtifactKind) =>
  kind === "markdown" ? ("file-text" as const) : ("shapes" as const);

function BotFace(props: { readonly environmentId: EnvironmentId; readonly id: string }) {
  const bot = useComposerBots(props.environmentId).find((entry) => entry.agent.id === props.id);
  return <BotCharacter id={props.id} appearance={bot?.appearance} size={18} />;
}

/** Who made a version and how long ago: a bot's character, or an icon for the others. */
export function ArtifactAuthor(props: {
  readonly author: Author;
  readonly createdAt: string;
  readonly environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const m = useMessages();
  const now = useNowMinuteMs();
  const { author } = props;
  return (
    <View className="min-w-0 shrink flex-row items-center gap-1.5">
      {author.kind === "bot" && author.id !== null ? (
        <BotFace environmentId={props.environmentId} id={author.id} />
      ) : (
        <UpIcon
          name={
            author.kind === "user" ? "user-circle" : author.kind === "agent" ? "message" : "robot"
          }
          size={15}
          tintColorClassName="accent-icon-muted"
        />
      )}
      <Text numberOfLines={1} className="min-w-0 shrink text-sm text-foreground-muted">
        {author.kind === "user"
          ? gt({ context: "author of a change: the person using the app" })`You`
          : author.name}
      </Text>
      <Text className="text-sm text-foreground-muted">
        {formatCompactRelativeTime(props.createdAt, m, now)}
      </Text>
    </View>
  );
}
