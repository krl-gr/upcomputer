import { useGT } from "gt-react-native";
import { Box, Icon, RNHostView } from "@expo/ui/jetpack-compose";
import { size } from "@expo/ui/jetpack-compose/modifiers";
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
import { CountBadge } from "./CountBadge";
import { NativeAppBar } from "./NativeAppBar.android";
import { useControlTheme } from "./useControlTheme";
import { useToolbarLayout } from "./useToolbarLayout";
import { trackedPress } from "../../features/observability/uiAnalytics";
import { useAdaptiveWorkspaceLayout } from "../../features/layout/adaptive-workspace-context";
import { BottomSheetContext } from "./BottomSheetContext";
import { FloatingTopBar } from "../../features/layout/workspace/FloatingTopBar";

const SEARCH_ICON = require("../../../assets/icons/search.xml");
const FILTER_ICON = require("../../../assets/icons/filter.xml");
const FILTER_FILLED_ICON = require("../../../assets/icons/filter-filled.xml");
const SLIDERS_ICON = require("../../../assets/icons/sliders.xml");
const PLUS_ICON = require("../../../assets/icons/plus.xml");
// Material TopAppBar: 48dp icon buttons, the last one 4dp from the end.
const ACTION_SIZE = 48;
const ACTION_END_INSET = 4;
// Material centers the bar's icons in its own 64dp, not in the taller bar large fonts ask for.
const MATERIAL_BAR_HEIGHT = 64;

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
  } & (
    | { readonly actions: MenuAction[]; readonly onSelect: (id: string) => void }
    // Opens a screen of filters instead of a menu, as Tasks does; `count` of them are on.
    | { readonly onPress: () => void; readonly count: number }
  );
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
  // Up.computer: on a phone's flat main tabs the bar floats over the panes.
  const { layout } = useAdaptiveWorkspaceLayout();
  const floating = enabled && !layout.usesSplitView && !use(BottomSheetContext);
  return (
    <WorkspaceAppBarStoreContext value={enabled ? store : null}>
      <FloatingTopBar floating={floating} bar={enabled ? <WorkspaceAppBarHost /> : null}>
        {props.children}
      </FloatingTopBar>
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

/**
 * Up.computer: on an Android phone's main tabs the bar and body share the screen's colour, as on
 * iOS, instead of a header band over a rounded card. Not in split view or a sheet over a tab.
 */
export function useFlatWorkspaceChrome() {
  const hasBar = useHasWorkspaceAppBar();
  const { layout } = useAdaptiveWorkspaceLayout();
  const inSheet = use(BottomSheetContext);
  return hasBar && !layout.usesSplitView && !inSheet;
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
  const flat = useFlatWorkspaceChrome();
  const sliders = filter?.icon === "sliders";
  const { height, paddingTop, paddingBottom } = useToolbarLayout();
  const actionTop = (Math.min(height, MATERIAL_BAR_HEIGHT) - ACTION_SIZE) / 2;
  const filterButton = (open: () => void) =>
    !filter ? null : searching ? (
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
    );
  const filterMenu = !filter ? null : "onPress" in filter ? (
    <View>
      {filterButton(filter.onPress)}
      <CountBadge count={filter.count} />
    </View>
  ) : (
    <AndroidAnchoredMenu
      actions={filter.actions}
      onPressAction={({ nativeEvent }) => filter.onSelect(nativeEvent.event)}
    >
      {filterButton}
    </AndroidAnchoredMenu>
  );
  // The bar draws the filter's glyph; the menu's button laid over it takes the touch. The glyph has
  // no semantics, so TalkBack only meets that button. Like the iPhone, the item in the corner comes
  // first: search, or else the filter. The glyph's two slots keep their place and only one has a
  // width, since Expo UI misdraws a moved child.
  const filterGlyph = (occupied: boolean) => (
    <Box contentAlignment="center" modifiers={[size(occupied ? ACTION_SIZE : 0, ACTION_SIZE)]}>
      <Icon
        source={sliders ? SLIDERS_ICON : filter?.customized ? FILTER_FILLED_ICON : FILTER_ICON}
        size={24}
        tint={
          !filter || !occupied
            ? "transparent"
            : sliders && filter.customized
              ? colors["--color-primary"]
              : tint
        }
      />
    </Box>
  );
  return (
    <View className={flat ? undefined : "bg-header"} style={{ paddingTop, paddingBottom }}>
      {searching ? (
        <View
          className="flex-row items-center gap-1"
          style={{
            height,
            paddingStart: ACTION_END_INSET,
            paddingEnd: filterMenu ? ACTION_END_INSET : 16,
          }}
        >
          <AndroidHeaderIconButton
            accessibilityLabel={gt`Close search`}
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
            containerColor={flat ? "transparent" : undefined}
            navigationIcon={
              props.onBack ? (
                <AndroidHeaderIconButton
                  accessibilityLabel={gt`Navigate up`}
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
            // Every slot always exists: Expo UI applies a child insert or removal a frame before the
            // other children's new props, so changing the slot count drew the wrong glyph mid-switch.
            nativeActions={
              <>
                {filterGlyph(search !== undefined)}
                {/* Not a Compose button: a disabled one would stay in the accessibility tree unnamed. */}
                <Box contentAlignment="center" modifiers={[size(ACTION_SIZE, ACTION_SIZE)]}>
                  <Icon
                    source={create ? PLUS_ICON : SEARCH_ICON}
                    size={24}
                    tint={
                      search
                        ? tint
                        : create
                          ? create.disabled
                            ? colors["--color-foreground-muted"]
                            : tint
                          : "transparent"
                    }
                  />
                </Box>
                {filterGlyph(search === undefined)}
              </>
            }
          />
          {search || create ? (
            <Pressable
              accessibilityLabel={(search ?? create)?.accessibilityLabel}
              accessibilityRole="button"
              accessibilityState={{ disabled: search === undefined && create?.disabled === true }}
              disabled={search === undefined && create?.disabled === true}
              android_ripple={{ borderless: true, radius: 20 }}
              // Create reports its own tap; search is the desktop sidebar's search.
              onPress={
                search ? trackedPress("button", "sidebar.search", search.onOpen) : create?.onPress
              }
              className="absolute"
              // Search sits in the corner; create sits inside the filter's corner slot, as its glyph does.
              style={{
                right: ACTION_END_INSET + (search ? 0 : ACTION_SIZE),
                top: actionTop,
                width: ACTION_SIZE,
                height: ACTION_SIZE,
              }}
            />
          ) : null}
          {filter ? (
            <View
              className="absolute"
              style={{
                right: ACTION_END_INSET + (search ? ACTION_SIZE : 0),
                top: actionTop,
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
