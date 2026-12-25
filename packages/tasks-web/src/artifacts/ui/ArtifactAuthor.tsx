import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ArtifactAuthor as Author } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react";
import { BotIcon, MessageSquareIcon, UserIcon } from "lucide-react";

import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { BotAvatar, useBots } from "../../bots/botData.tsx";

function BotFace(props: {
  readonly environmentId: EnvironmentId;
  readonly id: string;
  readonly size: number;
}) {
  const { bots } = useBots(props.environmentId);
  const appearance = bots.find((bot) => bot.agent.id === props.id)?.appearance;
  return <BotAvatar id={props.id} appearance={appearance} state="idle" size={props.size} />;
}

const ICONS = { worker: BotIcon, agent: MessageSquareIcon, user: UserIcon } as const;

/** The author's small face and name: a bot's character, or an icon for the others. */
export function ArtifactAuthor(props: {
  readonly author: Author;
  readonly environmentId: EnvironmentId;
  readonly size?: number;
  readonly className?: string;
}) {
  const gt = useGT();
  const { author, size = 14 } = props;
  const Icon = author.kind === "bot" ? BotIcon : ICONS[author.kind];
  const character = author.kind === "bot" && author.id !== null;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", props.className)}>
      <span
        aria-hidden
        className="grid shrink-0 place-content-center"
        // Hats and tools reach a little past the face.
        style={{ width: character ? size + 4 : size, height: size }}
      >
        {author.kind === "bot" && author.id !== null ? (
          <BotFace environmentId={props.environmentId} id={author.id} size={size} />
        ) : (
          <Icon className="size-3.5" />
        )}
      </span>
      <span className="truncate">
        {author.kind === "user"
          ? gt({ context: "author of a change: the person using the app" })`You`
          : author.name}
      </span>
    </span>
  );
}
