import { use, useCallback, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";

import { WorkspaceSlotOptionsContext } from "../../../native/v5-workspace-context";
import { InMoreStackContext } from "./MoreScreen";
import { moreStackCards, MORE_TAB } from "./moreTab";
import { WorkspaceTabsContext, useWorkspaceTabs } from "./WorkspaceTabsContext";
import { pinnedWorkspaceTabsAtom } from "./workspace-tabs-state";

type SlotWorkspace = NonNullable<ReturnType<typeof useWorkspaceTabs>>;
type Card = { readonly key: string; readonly name: string };

const moreCardKey = (homeKey: string) => `${homeKey}:more`;

/**
 * An iPhone's More tab as a native stack: More, then the section it opened, then that section's
 * pages. The router has one Home route for all of it, so More gets a card of its own, and Home's
 * card is the section. That gives sections UIKit's Back button and back swipe. An iPad and the Duo
 * show sections in columns instead, so they get null.
 */
export function moreStack<
  Route extends Card,
  Descriptor extends { readonly render: () => ReactNode },
>(input: {
  readonly home: Route;
  readonly homeDescriptor: Descriptor & { readonly options: object };
  readonly workspace: SlotWorkspace;
  readonly nativeColumns: boolean;
}) {
  const { home, homeDescriptor, workspace } = input;
  const cards = moreStackCards(workspace.state.selectedTab, workspace.settingsOpen);
  if (input.nativeColumns || cards === null || (Platform.OS === "ios" && Platform.isPad))
    return null;
  const more = { ...home, key: moreCardKey(home.key) };
  return {
    routes: cards === "more" ? [more] : [more, home],
    descriptors: {
      [more.key]: {
        ...homeDescriptor,
        route: more,
        render: () => <MoreCard>{homeDescriptor.render()}</MoreCard>,
      },
      [home.key]: {
        ...homeDescriptor,
        options: { ...homeDescriptor.options, headerBackVisible: true },
        render: () => <SectionCard>{homeDescriptor.render()}</SectionCard>,
      },
    },
  };
}

/** Shows More whatever section covers it, with header options apart from the section's. */
function MoreCard(props: { readonly children: ReactNode }) {
  const slot = use(WorkspaceSlotOptionsContext);
  // Header writers re-run when `set` changes, and `slot` changes with every write.
  const setOptions = slot?.set;
  const set = useCallback(
    (homeKey: string, options: object) => setOptions?.(moreCardKey(homeKey), options),
    [setOptions],
  );
  const slotOptions = slot && { byRoute: slot.byRoute, set };
  return (
    <WorkspaceSlotOptionsContext value={slotOptions}>
      <PinnedCard tab={MORE_TAB} settingsOpen={false}>
        {props.children}
      </PinnedCard>
    </WorkspaceSlotOptionsContext>
  );
}

/** Keeps its section while UIKit slides it away and the workspace is already on More. */
function SectionCard(props: { readonly children: ReactNode }) {
  const { state, settingsOpen } = useWorkspaceTabs()!;
  const [shown, setShown] = useState({ tab: state.selectedTab, settingsOpen });
  const section = moreStackCards(state.selectedTab, settingsOpen) === "section";
  if (section && (shown.tab !== state.selectedTab || shown.settingsOpen !== settingsOpen))
    setShown({ tab: state.selectedTab, settingsOpen });
  return (
    <PinnedCard tab={shown.tab} settingsOpen={shown.settingsOpen}>
      {props.children}
    </PinnedCard>
  );
}

function PinnedCard(props: {
  readonly tab: SlotWorkspace["state"]["selectedTab"];
  readonly settingsOpen: boolean;
  readonly children: ReactNode;
}) {
  const workspace = use(WorkspaceTabsContext)!;
  const stateAtom = useMemo(
    () => pinnedWorkspaceTabsAtom(workspace.stateAtom, props.tab),
    [workspace.stateAtom, props.tab],
  );
  return (
    <InMoreStackContext value={true}>
      <WorkspaceTabsContext value={{ ...workspace, stateAtom, settingsOpen: props.settingsOpen }}>
        {props.children}
      </WorkspaceTabsContext>
    </InMoreStackContext>
  );
}
