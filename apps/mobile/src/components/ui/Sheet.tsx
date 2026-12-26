import { useGT } from "gt-react-native";
import { useId, useState } from "react";
import { Platform, View } from "react-native";
import {
  FormSheet,
  type HeaderBarButtonItemWithMenu,
  ScreenStack,
  ScreenStackHeaderRightView,
} from "react-native-screens";
import { useResolveClassNames } from "uniwind";

import { nativeHeaderScrollEdgeEffects } from "../../native/StackHeader";
import { formSheetDetents } from "../../native/sheet-surface";
import { NativeHeader, NativeScreen } from "../../native/ThemedScreenStack";
import { upBarIconOfSymbol } from "../up-icons/upBarIcons";
import type { AppBarConfirm, AppBarMenu, AppBarMenuItem } from "./AppBar.types";
import { withTrackedAppBarMenus } from "./appBarAnalytics";
import { AppActivityIndicator } from "./AppActivityIndicator";
import { SheetOpenContext } from "./SheetOpenContext";

const HEADER_SCROLL_EDGE_EFFECTS = nativeHeaderScrollEdgeEffects(Platform.OS, Platform.Version);

const HEADER_PROPS = {
  backgroundColor: "rgba(0,0,0,0)",
  tintColorClassName: "accent-foreground",
  hideShadow: false,
  titleColorClassName: "accent-foreground",
  titleFontSize: 18,
  titleFontWeight: "800",
  translucent: true,
} as const;

export type { SheetProps } from "./Sheet.types";
import type { SheetProps } from "./Sheet.types";
import { useControlTheme } from "./useControlTheme";

function menuItems(
  items: ReadonlyArray<AppBarMenuItem>,
): HeaderBarButtonItemWithMenu["menu"]["items"] {
  return items.map((item) => {
    const icon = item.icon ? { type: "sfSymbol" as const, name: item.icon } : undefined;
    return "items" in item
      ? {
          type: "submenu",
          title: item.title,
          icon,
          displayInline: item.inline,
          items: menuItems(item.items),
        }
      : {
          type: "action",
          title: item.title,
          subtitle: item.subtitle,
          icon,
          state: item.selected ? "on" : undefined,
          disabled: item.disabled,
          destructive: item.destructive,
          onPress: item.onPress,
        };
  });
}

/** Native presentation. Scrollable children use automatic insets beneath the iOS header. */
export function Sheet(props: SheetProps) {
  const gt = useGT();
  const containerStyle = useResolveClassNames("bg-sheet");
  const { colors } = useControlTheme();
  const screenId = useId();
  const [kept, setKept] = useState(true);
  const isOpen = kept && props.open !== false;
  const close = () => {
    if (props.dismissDisabled) return;
    if (props.onCloseRequest) props.onCloseRequest();
    else setKept(false);
  };

  const { confirm, pages = [] } = props;
  const confirmItems = (action: AppBarConfirm, id: string) =>
    action.loading
      ? undefined
      : [
          {
            type: "button" as const,
            icon: {
              name: action.forward ? ("arrow.right" as const) : ("checkmark" as const),
              type: "sfSymbol" as const,
            },
            variant: "prominent" as const,
            tintColor: colors["--color-prominent-action"],
            accessibilityLabel: action.label,
            identifier: `app-sheet-confirm-${id}`,
            disabled: action.disabled,
            onPress: action.onPress,
          },
        ];
  const menuItem = (menu: AppBarMenu) => {
    const symbol = typeof menu.icon === "string" ? menu.icon : menu.icon.ios;
    const image = upBarIconOfSymbol(symbol);
    return {
      type: "menu" as const,
      icon: image
        ? { templateSource: image.source, type: "templateSource" as const }
        : { name: symbol, type: "sfSymbol" as const },
      accessibilityLabel: menu.title,
      identifier: `app-sheet-menu-${screenId}`,
      menu: { items: menuItems(menu.items) },
    };
  };
  const [menu] = withTrackedAppBarMenus({
    title: props.title,
    menus: props.menu ? [props.menu] : [],
  }).menus;
  const closeItem = {
    type: "button" as const,
    icon: { name: "xmark" as const, type: "sfSymbol" as const },
    accessibilityLabel: confirm ? gt`Cancel` : gt`Close ${{ title: props.title }}`,
    identifier: `app-sheet-close-${screenId}`,
    disabled: props.dismissDisabled,
    onPress: close,
  };

  return (
    <FormSheet
      isOpen={isOpen}
      detents={props.fullHeight ? [1] : formSheetDetents(0.5, 0.9)}
      prefersGrabberVisible
      preventNativeDismiss={props.dismissDisabled || props.onCloseRequest !== undefined}
      onNativeDismissPrevented={props.dismissDisabled ? undefined : props.onCloseRequest}
      // The header holds the close button, so the Duo needs no rail inside this sheet.
      prefersHorizontalBars
      nativeContainerStyle={containerStyle}
      onDidAppear={props.onShown}
      onDismiss={props.onClose}
      onNativeDismiss={props.onClose}
    >
      {/* Flex children are not bounded by the FormSheet host, so pin to its edges. */}
      <View collapsable={false} className="absolute inset-0 bg-sheet">
        <ScreenStack style={{ flex: 1 }}>
          <NativeScreen
            activityState={2}
            enabled
            isNativeStack
            screenId={`app-sheet-${screenId}`}
            scrollEdgeEffects={HEADER_SCROLL_EDGE_EFFECTS}
            className="flex-1 bg-sheet"
          >
            <SheetOpenContext value={isOpen}>{props.children}</SheetOpenContext>
            <NativeHeader
              {...HEADER_PROPS}
              hideBackButton
              hideShadow
              title={props.title}
              headerLeftBarButtonItems={confirm || menu ? [closeItem] : undefined}
              headerRightBarButtonItems={
                confirm ? confirmItems(confirm, screenId) : [menu ? menuItem(menu) : closeItem]
              }
            >
              <ConfirmProgress confirm={confirm} />
            </NativeHeader>
          </NativeScreen>
          {pages.map((page) => (
            <NativeScreen
              key={page.key}
              activityState={2}
              enabled
              isNativeStack
              screenId={`app-sheet-page-${screenId}-${page.key}`}
              scrollEdgeEffects={HEADER_SCROLL_EDGE_EFFECTS}
              className="absolute inset-0 bg-sheet"
              onDismissed={page.onBack}
            >
              <SheetOpenContext value={isOpen}>{page.children}</SheetOpenContext>
              <NativeHeader
                {...HEADER_PROPS}
                title={page.title}
                backButtonDisplayMode="minimal"
                headerRightBarButtonItems={
                  page.confirm ? confirmItems(page.confirm, `${screenId}-${page.key}`) : undefined
                }
              >
                <ConfirmProgress confirm={page.confirm} />
              </NativeHeader>
            </NativeScreen>
          ))}
        </ScreenStack>
      </View>
    </FormSheet>
  );
}

/** Takes the confirm button's place while its action runs. */
function ConfirmProgress({ confirm }: { readonly confirm: AppBarConfirm | undefined }) {
  if (!confirm?.loading) return null;
  return (
    <ScreenStackHeaderRightView>
      <View
        className="size-11 items-center justify-center"
        accessible
        accessibilityLabel={confirm.label}
        accessibilityState={{ busy: true }}
      >
        <AppActivityIndicator colorClassName="accent-prominent-action" />
      </View>
    </ScreenStackHeaderRightView>
  );
}
