import { BotIcon, UserIcon } from "lucide-react";

import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { BotAvatar } from "../../bots/botData.tsx";
import type { ArtifactAuthor as Author } from "../model.ts";

/** The author's small face and name: a bot's character, or an icon for a worker and for you. */
export function ArtifactAuthor(props: {
  readonly author: Author;
  readonly size?: number;
  readonly className?: string;
}) {
  const { author, size = 14 } = props;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", props.className)}>
      <span
        aria-hidden
        className="grid shrink-0 place-content-center"
        // Hats and tools reach a little past the face.
        style={{ width: author.kind === "bot" ? size + 4 : size, height: size }}
      >
        {author.kind === "bot" ? (
          <BotAvatar id={author.id} appearance={author.appearance} state="idle" size={size} />
        ) : author.kind === "worker" ? (
          <BotIcon className="size-3.5" />
        ) : (
          <UserIcon className="size-3.5" />
        )}
      </span>
      <span className="truncate">{author.name}</span>
    </span>
  );
}

/** What the row, the viewer and the link say while a bot writes the next version. */
export function ArtifactUpdating(props: { readonly name: string; readonly next: number }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-foreground">
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary" />
      <span className="truncate">
        {props.name} is updating to v{props.next}
      </span>
    </span>
  );
}
