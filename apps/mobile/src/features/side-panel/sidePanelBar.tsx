import type { MenuAction } from "@react-native-menu/menu";
import type {
  NativeStackHeaderItem,
  NativeStackHeaderItemMenu,
} from "@react-navigation/native-stack";
import { useGT } from "gt-react-native";
import {
  createContext,
  use,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  Platform,
  Pressable,
  View,
  type StyleProp,
  type TextInputInstance,
  type ViewStyle,
} from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { CountBadge } from "../../components/ui/CountBadge";
import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { Menu } from "../../components/ui/Menu";
import { SearchField } from "../../components/ui/SearchField";
import { UpIcon, type UpIconName } from "../../components/up-icons/UpIcon";
import { upBarIcon } from "../../components/up-icons/upBarIcons";
import { GlassCapsule } from "./GlassBarButton";
import { publishSidePanelRailItems } from "./sidePanelRail";
import { SidePanelSearchContext, SidePanelViewContext } from "./sidePanelSearch";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { WorkspaceSlotOptionsContext } from "../../native/v5-workspace-context";

type HeaderIcon = Extract<NativeStackHeaderItem, { type: "button" }>["icon"];
type HeaderMenuItem = NativeStackHeaderItemMenu["menu"]["items"][number];

/** The parts of a view's bar options the panel's one header row draws. */
interface ViewBarOptions {
  readonly unstable_headerRightItems?: (props: {
    readonly canGoBack: boolean;
  }) => ReadonlyArray<NativeStackHeaderItem>;
  readonly headerSearchBarOptions?: {
    readonly placeholder?: string;
    readonly onChangeText?: (event: { readonly nativeEvent: { readonly text: string } }) => void;
  };
  readonly unstable_headerToolbarItems?: () => ReadonlyArray<{
    readonly type: string;
    readonly placeholder?: string;
    readonly onSearchTextChange?: (text: string) => void;
  }>;
  /** What `SidePanelLeading` lifted out of the view, on the row's left. */
  readonly leading?: ReactNode;
}

const NO_ROUTES: ReadonlyMap<string, object> = new Map();

/** A title-only row (Side chat, a task) stays as tall as one with the bar's round buttons. */
const TITLE_HEIGHT = Platform.OS === "android" ? 48 : 44;

/** The bar options each open view sets, by view, so the panel's header shows the current one's. */
export function createSidePanelBarStore() {
  let bars: ReadonlyMap<string, object> = new Map();
  const listeners = new Set<() => void>();
  return {
    set(key: string, options: object) {
      bars = new Map(bars).set(key, { ...bars.get(key), ...options });
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => bars,
  };
}

export type SidePanelBarStore = ReturnType<typeof createSidePanelBarStore>;

/**
 * A view's screens write their bar (AppBar, SheetHeader, Toolbar) here instead of the pane's
 * own bar, which then stays hidden: the panel's header row draws the view's actions.
 */
export function SidePanelBarSlot(props: {
  readonly store: SidePanelBarStore;
  readonly viewKey: string;
  readonly children: ReactNode;
}) {
  const { store, viewKey } = props;
  const slot = useMemo(
    () => ({
      byRoute: NO_ROUTES,
      set: (_routeKey: string, options: object) => store.set(viewKey, options),
    }),
    [store, viewKey],
  );
  const lift = useMemo(
    () => (leading: ReactNode) => store.set(viewKey, { leading }),
    [store, viewKey],
  );
  return (
    <WorkspaceSlotOptionsContext value={slot}>
      <LeadingContext value={lift}>
        <SidePanelViewContext value>{props.children}</SidePanelViewContext>
      </LeadingContext>
    </WorkspaceSlotOptionsContext>
  );
}

const LeadingContext = createContext<((leading: ReactNode) => void) | null>(null);

/**
 * A view's own toolbar row, such as the terminal's Attach output and keyboard buttons, which in
 * the phone bot chat's panel moves into the top row beside the view's title: the view's content
 * then reaches down to the composer's edge instead of stopping above a row of its own. In place
 * everywhere else.
 */
export function SidePanelLeading(props: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  // The regular panel's header row leads with its view select, so the row stays in place there.
  const inBotChat = use(BotChatPanelContext) !== null;
  const slot = use(LeadingContext);
  const lift = inBotChat ? slot : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands this render's buttons to the panel's header row, which another subtree draws
  useLayoutEffect(() => {
    lift?.(props.children);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes the buttons back out of the header row when the view drops them
  useLayoutEffect(() => (lift ? () => lift(undefined) : undefined), [lift]);
  if (lift) return null;
  return <View className={props.className}>{props.children}</View>;
}

/** The view's bar as it is now: its actions, and its search with what is typed in it. */
function useViewBar(store: SidePanelBarStore, viewKey: string | null) {
  const gt = useGT();
  const bars = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const options = viewKey === null ? undefined : (bars.get(viewKey) as ViewBarOptions | undefined);
  const items = options?.unstable_headerRightItems?.({ canGoBack: false }) ?? [];
  const search = searchOf(options);
  const [searching, setSearching] = useState<{
    readonly key: string;
    readonly text: string;
  } | null>(null);
  const searchText = search && searching?.key === viewKey ? searching.text : null;
  const setSearch = (text: string | null) => {
    if (viewKey === null || search === null) return;
    setSearching(text === null ? null : { key: viewKey, text });
    search.onChange(text ?? "");
  };
  const button = search && {
    label: searchText === null ? search.placeholder : gt`Close search`,
    icon: searchText === null ? ("magnifyingglass" as const) : ("xmark.circle" as const),
    open: searchText !== null,
    toggle: () => setSearch(searchText === null ? "" : null),
  };
  const field =
    search && searchText !== null
      ? { placeholder: search.placeholder, text: searchText, onChange: setSearch }
      : null;
  return { options, items, searchButton: button, searchField: field };
}

function ViewSearchField(props: {
  readonly field: NonNullable<ReturnType<typeof useViewBar>["searchField"]>;
}) {
  const gt = useGT();
  const { field } = props;
  const input = useRef<TextInputInstance>(null);
  return (
    <SearchField
      inputRef={input}
      accessibilityLabel={field.placeholder}
      clearAccessibilityLabel={gt`Clear search`}
      placeholder={field.placeholder}
      value={field.text}
      onChangeText={field.onChange}
    />
  );
}

/**
 * The view's actions where the unfolded iPhone has its side bar: they go there, under the button
 * that closes the panel, and the panel itself only shows the view's search field while it is open.
 */
export function SidePanelRailRow(props: {
  readonly store: SidePanelBarStore;
  readonly viewKey: string | null;
  readonly threadKey: string;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const { threadKey } = props;
  const { items, searchButton, searchField } = useViewBar(props.store, props.viewKey);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the view's actions to the side bar, which belongs to the chat's native column
  useLayoutEffect(() => {
    publishSidePanelRailItems(threadKey, [
      ...items,
      ...(searchButton
        ? [
            {
              type: "button" as const,
              label: searchButton.label,
              icon: { type: "sfSymbol" as const, name: searchButton.icon },
              onPress: searchButton.toggle,
            },
          ]
        : []),
    ]);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes the actions back out of the side bar when the panel goes
  useLayoutEffect(() => () => publishSidePanelRailItems(threadKey, []), [threadKey]);
  return searchField ? (
    <View className="flex-row pb-2" style={props.style}>
      <ViewSearchField field={searchField} />
    </View>
  ) : null;
}

/**
 * The panel's one header row: `title` (the phone bot chat's view name) or `leading` (the view
 * select), the view's actions, `trailing`. Beside a title, the view's lifted row joins its actions.
 */
export function SidePanelHeaderRow(props: {
  readonly store: SidePanelBarStore;
  readonly viewKey: string | null;
  readonly title?: string;
  readonly leading: ReactNode;
  readonly trailing: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const {
    options,
    items: declared,
    searchButton,
    searchField,
  } = useViewBar(props.store, props.viewKey);
  // UIKit lists trailing items from the edge inward: the bot chat's row keeps the iPhone's order,
  // such as Tasks' menu in the corner and + inward.
  const items =
    Platform.OS === "ios" && props.title !== undefined ? [...declared].reverse() : declared;
  const leading = props.leading ?? options?.leading ?? null;
  // Android's bot chat row: the view's capsule draws the search button with its own.
  const searchInCapsule = Platform.OS === "android" && props.title !== undefined;

  return (
    <View className="pb-2 pl-4 pr-4" style={props.style}>
      <View className="flex-row items-center gap-2">
        {props.title === undefined ? (
          <View className="min-w-0 flex-1 flex-row items-center">{leading}</View>
        ) : (
          <>
            <View className="min-w-0 flex-1 justify-center" style={{ minHeight: TITLE_HEIGHT }}>
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                className="pl-1 text-[17px] font-t3-bold text-foreground"
              >
                {props.title}
              </Text>
            </View>
            {leading ? <View className="flex-row items-center">{leading}</View> : null}
          </>
        )}
        {searchButton && !searchInCapsule ? (
          <BarButton
            label={searchButton.label}
            icon={{ type: "sfSymbol", name: searchButton.icon }}
            onPress={searchButton.toggle}
          />
        ) : null}
        <SidePanelSearchContext value={searchInCapsule ? searchButton : null}>
          {items.map((item, index) => (
            // oxlint-disable-next-line react/no-array-index-key -- header items carry no id; a view's bar lists them in a fixed order
            <BarItem key={`${item.type}:${index}`} item={item} itemKey={String(index)} />
          ))}
        </SidePanelSearchContext>
        {props.trailing}
      </View>
      {searchField ? (
        <View className="flex-row pt-2 pr-1">
          <ViewSearchField field={searchField} />
        </View>
      ) : null}
    </View>
  );
}

/** A view's search: the bar's search field or, in compact width, the mail search toolbar. */
function searchOf(options: ViewBarOptions | undefined) {
  const field = options?.headerSearchBarOptions;
  if (field?.onChangeText) {
    const onChangeText = field.onChangeText;
    return {
      placeholder: field.placeholder ?? "",
      onChange: (text: string) => onChangeText({ nativeEvent: { text } }),
    };
  }
  const mail = options
    ?.unstable_headerToolbarItems?.()
    .find((item) => item.type === "mailSearchToolbar");
  if (mail?.onSearchTextChange) {
    return { placeholder: mail.placeholder ?? "", onChange: mail.onSearchTextChange };
  }
  return null;
}

function BarItem(props: { readonly item: NativeStackHeaderItem; readonly itemKey: string }) {
  const { item } = props;
  switch (item.type) {
    case "button":
      return (
        <BarButton
          label={item.accessibilityLabel ?? item.label}
          icon={item.icon}
          tintColor={item.tintColor}
          badge={item.badge?.value}
          disabled={item.disabled}
          onPress={item.onPress}
        />
      );
    case "menu": {
      const label = item.accessibilityLabel ?? item.label ?? item.menu.title ?? "";
      if (item.disabled) return <BarButton label={label} icon={item.icon} disabled />;
      const handlers = new Map<string, () => void>();
      const actions = menuActions(item.menu.items, props.itemKey, handlers);
      return (
        <Menu
          accessible
          accessibilityRole="button"
          accessibilityLabel={label}
          title={item.menu.title}
          actions={actions}
          onPressAction={({ nativeEvent }) => handlers.get(nativeEvent.event)?.()}
        >
          <GlassCapsule>
            <BarIcon icon={item.icon} label={label} tintColor={item.tintColor} />
          </GlassCapsule>
        </Menu>
      );
    }
    case "custom":
      return <View className="min-h-11 items-center justify-center">{item.element}</View>;
    default:
      return null;
  }
}

function BarButton(props: {
  readonly label: string;
  readonly icon: HeaderIcon;
  readonly tintColor?: unknown;
  readonly badge?: number | string | undefined;
  readonly disabled?: boolean;
  readonly onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: Boolean(props.disabled) }}
      disabled={props.disabled}
      onPress={props.onPress}
      hitSlop={4}
      android_ripple={{ borderless: true, radius: 24 }}
      className="active:opacity-60"
      style={props.disabled ? { opacity: 0.4 } : undefined}
    >
      <GlassCapsule>
        <BarIcon icon={props.icon} label={props.label} tintColor={props.tintColor} />
      </GlassCapsule>
      <CountBadge count={Number(props.badge ?? 0)} />
    </Pressable>
  );
}

const BAR_ICON_NAMES = [
  "chevron-left",
  "filter",
  "more-horizontal",
  "panel-bottom",
  "plus",
  "sliders",
] as const;

function BarIcon(props: {
  readonly icon: HeaderIcon;
  readonly label: string;
  readonly tintColor?: unknown;
}) {
  const { icon } = props;
  const tint = typeof props.tintColor === "string" ? props.tintColor : undefined;
  if (icon?.type === "image") {
    const name: UpIconName | undefined = BAR_ICON_NAMES.find(
      (candidate) => upBarIcon(candidate).source === icon.source,
    );
    if (name)
      return tint ? (
        <UpIcon name={name} size={20} tintColor={tint} />
      ) : (
        <UpIcon name={name} size={20} tintColorClassName="accent-icon" />
      );
  }
  if (icon?.type === "sfSymbol") {
    const name = icon.name as AppSymbolName;
    const size = String(icon.name).startsWith("up.") ? 20 : 18;
    return tint ? (
      <SymbolView name={name} size={size} tintColor={tint} />
    ) : (
      <SymbolView name={name} size={size} tintColorClassName="accent-icon" />
    );
  }
  return (
    <Text numberOfLines={1} className="px-2 text-[17px] text-foreground">
      {props.label}
    </Text>
  );
}

/** A native header menu's items as a `Menu`'s actions, with their handlers by action id. */
function menuActions(
  items: ReadonlyArray<HeaderMenuItem>,
  prefix: string,
  handlers: Map<string, () => void>,
): MenuAction[] {
  return items.flatMap((item, index): MenuAction[] => {
    if ("hidden" in item && item.hidden) return [];
    const id = `${prefix}:${index}`;
    const image = menuImage(item.icon);
    if (item.type === "submenu") {
      return [
        {
          id,
          title: item.label,
          image,
          displayInline: item.inline,
          subactions: menuActions(item.items, id, handlers),
        },
      ];
    }
    handlers.set(id, item.onPress);
    return [
      {
        id,
        title: item.label,
        subtitle: item.description,
        image,
        state: item.state,
        attributes:
          item.disabled || item.destructive
            ? { disabled: item.disabled, destructive: item.destructive }
            : undefined,
      },
    ];
  });
}

/** Native menu rows take SF Symbol names only, so the app's own icons drop out there. */
function menuImage(icon: HeaderIcon) {
  return icon?.type === "sfSymbol" && !String(icon.name).startsWith("up.")
    ? String(icon.name)
    : undefined;
}
