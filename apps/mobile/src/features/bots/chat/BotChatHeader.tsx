import type { AppBarMenu, AppBarTitlePill } from "../../../components/ui/AppBar.types";
import { createNativeHeaderMenu } from "../../../components/ui/nativeHeaderMenu.ios";
import { Toolbar } from "../../../components/ui/Toolbar";
import { NativeStackScreenOptions } from "../../../native/StackHeader";
import { BotChatPill } from "./BotChatPill";

/**
 * A bot chat's bar on the phone: only the bot's pill, centered. Back and the side panel button
 * sit under the composer (BotChatBar), where a thumb reaches them. The open side panel takes the
 * whole screen above the composer, so the bar goes while it is open.
 */
export function BotChatHeader(props: {
  readonly title: string;
  readonly hidden: boolean;
  readonly pill: AppBarTitlePill;
  readonly activityMenu?: AppBarMenu | null;
}) {
  const { pill } = props;
  const title = <BotChatPill {...pill} />;
  return (
    <>
      <NativeStackScreenOptions
        optionsVersion={[pill.label, pill.icon, props.hidden]}
        options={{
          headerShown: !props.hidden,
          headerBackVisible: false,
          // The chat's bar is an "editor" bar, which leads with its title. This one centers it.
          unstable_navigationItemStyle: "navigator",
          title: props.title,
          headerTitle: () => title,
        }}
      />
      {props.activityMenu && !props.hidden ? (
        <Toolbar placement="right">{createNativeHeaderMenu(props.activityMenu)}</Toolbar>
      ) : null}
    </>
  );
}
