import {
  createElement,
  lazy,
  Suspense,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from "react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useMessages, type M } from "gt-react";

import { BlankWorkspacePage } from "../components/BlankWorkspacePage";
import { Empty } from "../components/ui/empty";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "../components/ui/sidebar";
import { SIDEBAR_AFTER_SEARCH_GAP, SIDEBAR_MENU_SCOPE } from "../sidebarMetrics/sidebarMetrics";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import {
  SidebarCompactTooltip,
  useSidebarFooterTooltipSide,
} from "../adaptiveSidebar/adaptiveSidebar";
import { cn } from "../lib/utils";
import { WEB_PRODUCT } from "./productEntry";
import { useHiddenRightPanelSurfaces } from "./rightPanelSurfaceVisibility";
import { PLANNER_NAVIGATION, usePlannerShownInSidebar } from "./sidebarPlannerVisibility";
import type {
  ExperimentalWebArchiveSectionProps,
  ExperimentalWebRightPanelSurfaceContribution,
  ExperimentalWebRightPanelSurfaceProps,
  ExperimentalWebThreadAccessoryProps,
  ExperimentalWebThreadRowAccessoryProps,
} from "./WebFeature";
import {
  findExperimentalWebRightPanelSurface,
  isExperimentalWebNavigationActive,
  type ExperimentalWebProductComposition,
} from "./WebProduct";

/** Each feature's row accessory wraps the next one's, ending at the timestamp. */
export function threadRowAccessoryElement(
  product: ExperimentalWebProductComposition,
  props: ExperimentalWebThreadRowAccessoryProps,
): ReactNode {
  return product.features.reduceRight<ReactNode>(
    (fallback, feature) =>
      feature.threadRowAccessory
        ? createElement(feature.threadRowAccessory, { ...props, fallback, key: feature.id })
        : fallback,
    props.fallback,
  );
}

export function chatHeaderAccessoryElements(
  product: ExperimentalWebProductComposition,
  props: ExperimentalWebThreadAccessoryProps,
): ReadonlyArray<ReactNode> {
  return product.features.flatMap((feature) =>
    feature.chatHeaderAccessory
      ? [createElement(feature.chatHeaderAccessory, { ...props, key: feature.id })]
      : [],
  );
}

const rowNavigation = WEB_PRODUCT.navigation.filter((item) => item.placement === undefined);
const footerNavigation = WEB_PRODUCT.navigation.filter((item) => item.placement === "footer");

function useNavigateTo() {
  const navigate = useNavigate();
  return (path: string) => {
    void navigate({ to: "/$", params: { _splat: path.slice(1) } });
  };
}

/** Feature entries in the sidebar's primary navigation. */
export function ProductSidebarNavigation() {
  const m = useMessages();
  const navigateTo = useNavigateTo();
  const pathname = useLocation({ select: (location) => location.pathname });
  const [plannerShown] = usePlannerShownInSidebar();
  const items = plannerShown
    ? rowNavigation
    : rowNavigation.filter((item) => item !== PLANNER_NAVIGATION);
  if (items.length === 0) return null;
  return (
    <div className={cn(SIDEBAR_AFTER_SEARCH_GAP, SIDEBAR_MENU_SCOPE)}>
      <SidebarMenu>
        {items.map((item) => {
          const Icon = item.icon;
          const Accessory = item.accessory;
          return (
            <SidebarMenuItem key={item.id}>
              <SidebarCompactTooltip label={m(item.label)}>
                <SidebarMenuButton
                  data-track={`nav.${item.id}`}
                  isActive={isExperimentalWebNavigationActive(item, pathname)}
                  onClick={() => navigateTo(item.path)}
                >
                  {Icon ? <Icon /> : null}
                  <span className="flex-1 truncate">{m(item.label)}</span>
                  {Accessory ? (
                    <span className="ml-auto shrink-0 tabular-nums">
                      <Accessory />
                    </span>
                  ) : null}
                </SidebarMenuButton>
              </SidebarCompactTooltip>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </div>
  );
}

/** Feature entries placed in the sidebar footer, as its utility buttons are. */
export function ProductSidebarFooterNavigation() {
  const m = useMessages();
  const navigateTo = useNavigateTo();
  const pathname = useLocation({ select: (location) => location.pathname });
  const tooltipSide = useSidebarFooterTooltipSide();
  return footerNavigation.map((item) => {
    const Icon = item.icon;
    return (
      <SidebarMenuItem key={item.id} className="shrink-0">
        <Tooltip>
          <TooltipTrigger
            render={
              <SidebarMenuButton
                aria-label={m(item.label)}
                data-track={`nav.${item.id}`}
                isActive={isExperimentalWebNavigationActive(item, pathname)}
                onClick={() => navigateTo(item.path)}
                size="icon"
              >
                {Icon ? <Icon /> : null}
              </SidebarMenuButton>
            }
          />
          <TooltipPopup side={tooltipSide}>{m(item.label)}</TooltipPopup>
        </Tooltip>
      </SidebarMenuItem>
    );
  });
}

/** Feature settings sections, after core's in the settings navigation. */
export function ProductSettingsNavItems(props: { readonly pathname: string }) {
  const m = useMessages();
  const navigate = useNavigate();
  return WEB_PRODUCT.settings.map((page) => {
    const Icon = page.icon;
    return (
      <SidebarMenuItem key={page.path}>
        <SidebarMenuButton
          data-track={`settings.nav.${page.id}`}
          data-settings-section={page.path}
          aria-current={props.pathname === page.path ? "page" : undefined}
          isActive={props.pathname === page.path}
          onClick={() => {
            void navigate({
              to: "/settings/$section",
              params: { section: page.path.slice("/settings/".length) },
              hash: "",
              replace: true,
              hashScrollIntoView: false,
            });
          }}
        >
          {Icon ? <Icon /> : null}
          <span className="truncate">{m(page.label)}</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  });
}

export function ProductThreadRowAccessory(props: ExperimentalWebThreadRowAccessoryProps) {
  return threadRowAccessoryElement(WEB_PRODUCT, props);
}

/** Whether a feature lists archived items in Settings, Archive; it then draws the empty page. */
export const PRODUCT_ARCHIVE_SECTIONS = WEB_PRODUCT.features.some(
  (feature) => feature.archiveSection,
);

/** Each feature's archived items, above the archived threads. */
export function ProductArchiveSections(props: ExperimentalWebArchiveSectionProps) {
  return WEB_PRODUCT.features.flatMap((feature) =>
    feature.archiveSection
      ? [createElement(feature.archiveSection, { ...props, key: feature.id })]
      : [],
  );
}

export function ProductChatHeaderAccessory(props: ExperimentalWebThreadAccessoryProps) {
  return chatHeaderAccessoryElements(WEB_PRODUCT, props);
}

/** What a chat shows before its first message: `children`, or a feature's own for its chats. */
export function ProductEmptyChat(props: {
  readonly threadRef: ScopedThreadRef | null;
  readonly children: ReactNode;
}) {
  const { threadRef } = props;
  const empty = <Empty size="compact">{props.children}</Empty>;
  if (threadRef === null) return empty;
  return WEB_PRODUCT.features.reduceRight<ReactNode>(
    (fallback, feature) =>
      feature.emptyChat
        ? createElement(feature.emptyChat, { ...threadRef, fallback, key: feature.id })
        : fallback,
    empty,
  );
}

export function ProductSidebarSections() {
  return WEB_PRODUCT.features.flatMap((feature) =>
    feature.sidebarSection ? [createElement(feature.sidebarSection, { key: feature.id })] : [],
  );
}

/** Every feature's app-wide coordinator. */
export function ProductCoordinators() {
  return WEB_PRODUCT.features.flatMap((feature) =>
    feature.coordinator ? [createElement(feature.coordinator, { key: feature.id })] : [],
  );
}

// One lazy component per page, created once for the build's product.
const routePages = new Map<string, ComponentType>(
  WEB_PRODUCT.routes.map((route) => [route.path, lazy(route.load)]),
);
const settingsPages = new Map<string, ComponentType>(
  WEB_PRODUCT.settings.map((page) => [page.path, lazy(page.load)]),
);
const rightPanelSurfaces = new Map<string, ComponentType<ExperimentalWebRightPanelSurfaceProps>>(
  WEB_PRODUCT.rightPanelSurfaces.map((surface) => [surface.id, lazy(surface.load)]),
);

function ProductPage(props: {
  readonly page: ComponentType | undefined;
  readonly fallback: ReactNode;
}) {
  const Page = props.page;
  // The path moved on to another route that is still loading.
  if (Page === undefined) return props.fallback;
  return (
    <Suspense fallback={props.fallback}>
      <Page />
    </Suspense>
  );
}

/** The feature page at a top-level path; the route has already checked it exists. */
export function ProductRoutePage(props: { readonly pathname: string }) {
  // A page sets its own background, so it loads on a blank page. Keyed by
  // path, so the previous page never stays up under the next one's nav item.
  // The pathname is the location's, which moves before the next route loads.
  return (
    <ProductPage
      key={props.pathname}
      page={routePages.get(props.pathname)}
      fallback={<BlankWorkspacePage />}
    />
  );
}

/** The feature settings section at a path; the route has already checked it exists. */
export function ProductSettingsPage(props: { readonly pathname: string }) {
  return (
    <ProductPage key={props.pathname} page={settingsPages.get(props.pathname)} fallback={null} />
  );
}

/** Feature surfaces the right panel beside a thread offers after core's. */
export function productRightPanelSurfaces(): ReadonlyArray<ExperimentalWebRightPanelSurfaceContribution> {
  return WEB_PRODUCT.rightPanelSurfaces;
}

/** The same, without the ones the person turned off in Settings. */
export function useShownProductRightPanelSurfaces(): ReadonlyArray<ExperimentalWebRightPanelSurfaceContribution> {
  const { hidden } = useHiddenRightPanelSurfaces();
  return WEB_PRODUCT.rightPanelSurfaces.filter((surface) => !hidden.includes(surface.id));
}

const tabFamilies = new Map(
  WEB_PRODUCT.rightPanelTabFamilies.map((family) => [
    family.id,
    { family, component: lazy(family.load) },
  ]),
);

/** The family and instance a surface id of the form `<family>:<instance>` names. */
function tabFamilyInstance(featureSurfaceId: string) {
  const separator = featureSurfaceId.indexOf(":");
  if (separator < 1) return undefined;
  const entry = tabFamilies.get(featureSurfaceId.slice(0, separator));
  return entry && { ...entry, instanceId: featureSurfaceId.slice(separator + 1) };
}

export function productRightPanelSurface(
  id: string,
): ExperimentalWebRightPanelSurfaceContribution | undefined {
  const instance = tabFamilyInstance(id);
  if (instance === undefined) return findExperimentalWebRightPanelSurface(WEB_PRODUCT, id);
  const { family, instanceId } = instance;
  return {
    id,
    label: family.title(instanceId) ?? family.label,
    shortcut: "",
    icon: family.icon,
    load: () => Promise.reject(new Error("A tab family's surface loads through its family.")),
  };
}

/** A feature tab's own context menu entries, ready to run. */
export type ProductTabMenu = (featureSurfaceId: string) => Promise<
  ReadonlyArray<{
    readonly id: `feature:${string}`;
    readonly label: string;
    readonly run: () => void;
  }>
>;

/** What the tabs beside `chat` add to their context menu. One that fails to answer adds nothing. */
export function useProductTabMenu(chat: ScopedThreadRef): ProductTabMenu {
  const m = useMessages();
  const navigate = useNavigate();
  return async (featureSurfaceId) => {
    const instance = tabFamilyInstance(featureSurfaceId);
    const asked = instance?.family.menuActions?.(instance.instanceId, chat);
    const actions = await (asked ?? Promise.resolve([])).catch(() => []);
    return actions.map((action) => ({
      id: `feature:${action.id}` as const,
      label: m(action.label),
      run: () => action.run({ navigate }),
    }));
  };
}

// Counts title changes of every tab family, for the tab strip below.
let tabTitlesRevision = 0;
const subscribeTabTitles = (listener: () => void) => {
  const unsubscribes = WEB_PRODUCT.rightPanelTabFamilies.map((family) =>
    family.subscribeTitles(() => {
      tabTitlesRevision += 1;
      listener();
    }),
  );
  return () => {
    for (const unsubscribe of unsubscribes) unsubscribe();
  };
};
const readTabTitlesRevision = () => tabTitlesRevision;

const renewedResolvers = new WeakMap<M, { readonly revision: number; readonly resolver: M }>();

/**
 * The tab strip's message resolver, renewed when a tab family's title changes (a task renamed
 * while its tab is open). The strip's memoized tab titles depend on the resolver, so they follow.
 */
export function useProductTabTitleMessages(resolve: M): M {
  const revision = useSyncExternalStore(
    subscribeTabTitles,
    readTabTitlesRevision,
    readTabTitlesRevision,
  );
  return renewResolver(resolve, revision);
}

function renewResolver(resolve: M, revision: number): M {
  if (revision === 0) return resolve;
  const renewed = renewedResolvers.get(resolve);
  if (renewed?.revision === revision) return renewed.resolver;
  const resolver: M = (message, values) => resolve(message, values);
  renewedResolvers.set(resolve, { revision, resolver });
  return resolver;
}

/** A feature surface's content; nothing for a surface this build does not have. */
export function ProductRightPanelSurface(
  props: ExperimentalWebRightPanelSurfaceProps & { readonly featureSurfaceId: string },
) {
  const instance = tabFamilyInstance(props.featureSurfaceId);
  if (instance) {
    return (
      <Suspense fallback={null}>
        {createElement(instance.component, {
          key: instance.instanceId,
          environmentId: props.environmentId,
          threadId: props.threadId,
          projectId: props.projectId,
          instanceId: instance.instanceId,
        })}
      </Suspense>
    );
  }
  const surface = rightPanelSurfaces.get(props.featureSurfaceId);
  if (surface === undefined) return null;
  return (
    <Suspense fallback={null}>
      {createElement(surface, {
        environmentId: props.environmentId,
        threadId: props.threadId,
        projectId: props.projectId,
      })}
    </Suspense>
  );
}
