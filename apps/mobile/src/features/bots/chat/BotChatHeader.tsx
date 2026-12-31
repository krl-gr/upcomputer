import { useNavigation } from "@react-navigation/native";
import { useGT } from "gt-react-native";

import type { AppBarMenu, AppBarTitlePill } from "../../../components/ui/AppBar.types";
import { createNativeHeaderMenu } from "../../../components/ui/nativeHeaderMenu.ios";
import { Toolbar } from "../../../components/ui/Toolbar";
import { NativeStackScreenOptions } from "../../../native/StackHeader";
import { BotChatPill } from "./BotChatPill";

/**
 * A bot chat's bar on the phone, on its chat tab: Back to the list at the top left, the bot's
 * pill centered and the chat's menu. A panel tab draws its own top row, so the bar goes while
 * one is open.
 */
export function BotChatHeader(props: {
  readonly title: string;
  readonly hidden: boolean;
  readonly pill: AppBarTitlePill;
  readonly activityMenu?: AppBarMenu | null;
  readonly onBack: () => void;
}) {
  const gt = useGT();
  const { pill } = props;
  const title = <BotChatPill {...pill} />;
  // UIKit's own Back button, not one of ours that looks like it: without it UIKit turns off the
  // swipe back that works across the whole screen in every other chat.
  const nativeBack = useNavigation().canGoBack();
  return (
    <>
      <NativeStackScreenOptions
        optionsVersion={[pill.label, pill.icon, props.hidden]}
        options={{
          headerShown: !props.hidden,
          headerBackVisible: nativeBack,
          // The chat's bar is an "editor" bar, which leads with its title. This one centers it.
          unstable_navigationItemStyle: "navigator",
          title: props.title,
          headerTitle: () => title,
        }}
      />
      {props.hidden || nativeBack ? null : (
        <Toolbar placement="left">
          <Toolbar.Button
            accessibilityLabel={gt`Back to the list`}
            icon="chevron.left"
            onPress={props.onBack}
            separateBackground
          />
        </Toolbar>
      )}
      {props.activityMenu && !props.hidden ? (
        <Toolbar placement="right">{createNativeHeaderMenu(props.activityMenu)}</Toolbar>
      ) : null}
    </>
  );
}
