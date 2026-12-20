import { SheetHeader } from "../../../components/ui/SheetHeader";
import type { SheetHeaderProps } from "../../../components/ui/SheetHeader.types";
import { BotChatPanelAppBar } from "./BotChatPanelAppBar";
import { useInBotChatPanel } from "./botChatPanelContext";

/**
 * A view's sheet header that, inside the phone bot chat's panel, hands its actions to the
 * panel's title row instead of drawing a bar of its own: the row names the view, and the tab's
 * long press closes it. The iPhone's sheet header already goes to that row.
 */
export function BotChatSheetHeader(props: SheetHeaderProps) {
  if (useInBotChatPanel())
    return <BotChatPanelAppBar title={props.title} actions={props.actions} menus={props.menus} />;
  return <SheetHeader {...props} />;
}
