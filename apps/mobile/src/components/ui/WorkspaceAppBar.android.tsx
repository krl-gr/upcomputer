import { useGT } from "gt-react-native";
import { Icon, IconButton, RNHostView } from "@expo/ui/jetpack-compose";
import { semantics, size } from "@expo/ui/jetpack-compose/modifiers";
import type { MenuAction } from "@react-native-menu/menu";
import {
  createContext,
  use,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Pressable, View } from "react-native";

import { NativeWorkspaceTabActivityContext } from "../../native/v5-workspace-context";
import { AndroidAnchoredMenu } from "./AndroidAnchoredMenu.android";
import { AndroidHeaderIconButton } from "./AndroidScreenHeader.android";
import { AppText } from "./AppText";
import { NativeAppBar } from "./NativeAppBar.android";
import { useControlTheme } from "./useControlTheme";
import { useToolbarLayout } from "./useToolbarLayout";

const SEARCH_ICON = require("../../../assets/icons/search.xml");
const FILTER_ICON = require("../../../assets/icons/filter.xml");
const FILTER_FILLED_ICON = require("../../../assets/icons/filter-filled.xml");
const SLIDERS_ICON = require("../../../assets/icons/sliders.xml");
const PLUS_ICON = require("../../../assets/icons/plus.xml");
// Material TopAppBar: 48dp icon buttons, the last one 4dp from the end.
const ACTION_SIZE = 48;
const ACTION_END_INSET = 4;

export interface WorkspaceAppBarProps {
  readonly title: string;
  readonly titleContent?: ReactNode;
  /** Up, for a section opened from another tab, such as Settings from More. */
  readonly onBack?: () => void;
  readonly search?: {
    readonly accessibilityLabel: string;
    readonly active: boolean;
    readonly field: ReactNode;
    readonly onOpen: () => void;
    readonly onClose: () => void;
  };
  /** A tab without search, such as Tasks, shows its create button in search's place. */
  readonly create?: {
    readonly accessibilityLabel: string;
    readonly disabled: boolean;
    readonly onPress: () => void;
  };
  /** Stays in the bar while searching, so it still narrows the results. */
  readonly filter?: {
    readonly accessibilityLabel: string;
    readonly customized: boolean;
    /** Sliders, as iOS's view and filter menus, tint when customized instead of filling. */
    readonly icon?: "filter" | "sliders";
    readonly actions: MenuAction[];
    readonly onSelect: (id: string) => void;
  };
}

function createWorkspaceAppBarStore() {
  let owner: object | null = null;
  let content: WorkspaceAppBarProps | null = null;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: () => content,
    set: (nextOwner: object, next: WorkspaceAppBarProps) => {
      owner = nextOwner;
      content = next;
      emit();
    },
    clear: (previousOwner: object) => {
      if (owner !== previousOwner) return;
      owner = null;
      content = null;
      emit();
    },
  };
}

const WorkspaceAppBarStoreContext = createContext<ReturnType<
  typeof createWorkspaceAppBarStore
> | null>(null);

/**
 * Hosts one app bar above a set of workspace tab panes, so a tab switch swaps the bar's contents
 * instead of mounting a Compose bar per pane. The shown tab projects its contents into it.
 */
export function WorkspaceAppBarScope(props: {
  readonly children: ReactNode;
  /** Off, panes draw their own bars; the children keep their place so toggling keeps their state. */
  readonly enabled?: boolean;
}) {
  const [store] = useState(createWorkspaceAppBarStore);
  const enabled = props.enabled ?? true;
  return (
    <WorkspaceAppBarStoreContext value={enabled ? store : null}>
      {enabled ? <WorkspaceAppBarHost /> : null}
      {props.children}
    </WorkspaceAppBarStoreContext>
  );
}

function WorkspaceAppBarHost() {
  const store = use(WorkspaceAppBarStoreContext)!;
  const content = useSyncExternalStore(store.subscribe, store.get, store.get);
  return <WorkspaceAppBarView {...(content ?? { title: "" })} />;
}

export function useHasWorkspaceAppBar() {
  return use(WorkspaceAppBarStoreContext) !== null;
}

/** Shows a tab's header in the enclosing scope's bar, or inline outside one. */
export function WorkspaceAppBar(props: WorkspaceAppBarProps) {
  const store = use(WorkspaceAppBarStoreContext);
  const [owner] = useState(() => ({}));
  // A retained tab stays mounted while hidden and still re-renders, so only the shown tab writes.
  const tabActive = use(NativeWorkspaceTabActivityContext)?.active ?? true;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- projects this tab's header into the out-of-tree workspace bar after every commit
  useLayoutEffect(() => {
    if (tabActive) store?.set(owner, props);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the workspace bar when this tab hides or unmounts
  useLayoutEffect(
    () => (store && tabActive ? () => store.clear(owner) : undefined),
    [store, owner, tabActive],
  );
  return store ? null : <WorkspaceAppBarView {...props} />;
}

interface BarSlot {
  readonly enabled: boolean;
  readonly onClick: (() => void) | undefined;
  readonly label: string | undefined;
  readonly source: number;
  readonly tint: string;
}

function barSlot(slot: BarSlot) {
  return (
    <IconButton
      enabled={slot.enabled}
      onClick={slot.onClick}
      modifiers={[
        size(ACTION_SIZE, ACTION_SIZE),
        ...(slot.label ? [semantics({ contentDescription: slot.label })] : []),
      ]}
    >
      <Icon source={slot.source} size={24} tint={slot.tint} />
    </IconButton>
  );
}

/**
 * Every tab draws the same bar, so a switch only changes its contents. The actions are Compose nodes
 * and the title host keeps one height: React Native content hosted in Compose lags Compose's layout
 * by a frame whenever its size changes, which showed as the filter jumping between tabs.
 */
function WorkspaceAppBarView(props: WorkspaceAppBarProps) {
  const gt = useGT();
  const { search, filter } = props;
  const create = search ? undefined : props.create;
  const searching = search?.active === true;
  const { colors } = useControlTheme();
  const tint = colors["--color-header-foreground"];
  const sliders = filter?.icon === "sliders";
  const { height, paddingTop, paddingBottom } = useToolbarLayout();
  const filterMenu = filter ? (
    <AndroidAnchoredMenu
      actions={filter.actions}
      onPressAction={({ nativeEvent }) => filter.onSelect(nativeEvent.event)}
    >
      {(open) =>
        searching ? (
          <AndroidHeaderIconButton
            accessibilityLabel={filter.accessibilityLabel}
            icon={
              sliders
                ? "up.sliders"
                : filter.customized
                  ? "line.3.horizontal.decrease.circle.fill"
                  : "line.3.horizontal.decrease.circle"
            }
            tinted={sliders && filter.customized}
            onPress={open}
          />
        ) : (
          // The bar draws the icon; this takes the touch so the menu can anchor to the slot.
          <Pressable
            accessibilityLabel={filter.accessibilityLabel}
            accessibilityRole="button"
            android_ripple={{ borderless: true, radius: 20 }}
            onPress={open}
            style={{ width: ACTION_SIZE, height: ACTION_SIZE }}
          />
        )
      }
    </AndroidAnchoredMenu>
  ) : null;
  const searchOrCreate: BarSlot = {
    enabled: search !== undefined || create?.disabled === false,
    onClick: search?.onOpen ?? create?.onPress,
    label: search?.accessibilityLabel ?? create?.accessibilityLabel,
    source: create ? PLUS_ICON : SEARCH_ICON,
    tint: search
      ? tint
      : create
        ? create.disabled
          ? colors["--color-foreground-muted"]
          : tint
        : "transparent",
  };
  // The bar draws the filter's glyph; the menu's button laid over it takes the touch.
  const filterGlyph: BarSlot = {
    enabled: false,
    onClick: undefined,
    label: undefined,
    source: sliders ? SLIDERS_ICON : filter?.customized ? FILTER_FILLED_ICON : FILTER_ICON,
    tint: !filter ? "transparent" : sliders && filter.customized ? colors["--color-primary"] : tint,
  };
  // Like the iPhone, the item in the corner comes first: search, or else the filter. The slots
  // keep their type and only swap contents, since Expo UI misdraws a moved child.
  const [first, second] = search ? [filterGlyph, searchOrCreate] : [searchOrCreate, filterGlyph];
  return (
    <View className="bg-header" style={{ paddingTop, paddingBottom }}>
      {searching ? (
        <View
          className="flex-row items-center gap-1"
          style={{ height, paddingHorizontal: ACTION_END_INSET }}
        >
          <AndroidHeaderIconButton
            accessibilityLabel={gt("Close search")}
            icon="arrow.left"
            onPress={search.onClose}
          />
          {search.field}
          {filterMenu}
        </View>
      ) : (
        <View>
          <NativeAppBar
            // Compose ignores a navigation slot added after the bar first composes, so Up gets a
            // fresh bar. Only More's sections have it, so tab switches elsewhere keep one bar.
            key={props.onBack ? "up" : "top"}
            navigationIcon={
              props.onBack ? (
                <AndroidHeaderIconButton
                  accessibilityLabel={gt("Navigate up")}
                  icon="arrow.left"
                  onPress={props.onBack}
                />
              ) : undefined
            }
            title={
              <RNHostView matchContents={{ vertical: true }}>
                <View
                  collapsable={false}
                  className="justify-center"
                  style={{ height: ACTION_SIZE }}
                >
                  {props.titleContent ?? (
                    <AppText textRole="title" numberOfLines={1} className="text-header-foreground">
                      {props.title}
                    </AppText>
                  )}
                </View>
              </RNHostView>
            }
            // Both slots always exist: Expo UI applies a child insert or removal a frame before the
            // other children's new props, so changing the slot count drew the wrong glyph mid-switch.
            nativeActions={
              <>
                {barSlot(first)}
                {barSlot(second)}
              </>
            }
          />
          {filter ? (
            <View
              className="absolute"
              style={{
                right: ACTION_END_INSET + (search ? ACTION_SIZE : 0),
                top: (height - ACTION_SIZE) / 2,
              }}
            >
              {filterMenu}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}
