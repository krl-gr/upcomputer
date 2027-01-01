import { useMessages } from "gt-react";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleUserRoundIcon,
  CircleXIcon,
  ClockIcon,
  MessageCircleQuestionMarkIcon,
  ShieldAlertIcon,
} from "lucide-react";
import type { ComponentType } from "react";

import { cn } from "../../../../apps/web/src/lib/utils.ts";
import type { BotStatus } from "./botStatus.ts";

const ICONS: {
  readonly [Kind in NonNullable<BotStatus["label"]>["kind"]]: ComponentType<{
    readonly className?: string;
  }> | null;
} = {
  preparing: CircleDashedIcon,
  working: CircleDashedIcon,
  waiting: ClockIcon,
  approval: ShieldAlertIcon,
  input: MessageCircleQuestionMarkIcon,
  action: MessageCircleQuestionMarkIcon,
  request: CircleUserRoundIcon,
  done: CircleCheckIcon,
  failed: CircleXIcon,
  limited: CircleAlertIcon,
  // A thread's label; a bot row has no draft status.
  draft: null,
};

/** A bot's status as an icon and its name, in a thread row's status hue; the row already speaks it. */
export function BotStatusLabel({ status }: { readonly status: BotStatus }) {
  const m = useMessages();
  if (status.label === null) return null;
  const Icon = ICONS[status.label.kind];
  return (
    <span
      aria-hidden
      data-bot-status={status.label.kind}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-xs whitespace-nowrap",
        status.label.className,
      )}
    >
      {Icon ? <Icon className="size-3.5 shrink-0" /> : null}
      {m(status.label.label)}
    </span>
  );
}
