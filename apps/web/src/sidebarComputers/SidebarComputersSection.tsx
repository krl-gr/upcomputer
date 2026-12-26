import { isMacPlatform } from "@t3tools/shared/keybindings";
import * as Schema from "effect/Schema";
import { T, useGT, useMessages } from "gt-react";
import { InfoIcon } from "lucide-react";
import { useEffect } from "react";

import { EnvironmentMachineIcon } from "../components/EnvironmentMachineIcon";
import { Collapsible, CollapsiblePanel } from "../components/ui/collapsible";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "../components/ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import { SidebarCompactTooltip } from "../adaptiveSidebar/adaptiveSidebar";
import { useOpenComputerPage, useOpenComputerPageId } from "../computerPage/computerPageRoute";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { useStableCallback } from "../hooks/useStableCallback";
import { cn } from "../lib/utils";
import {
  SIDEBAR_ICON_SIZE,
  SIDEBAR_MENU_SCOPE,
  SIDEBAR_SECTION_GAP,
  SIDEBAR_SECTION_HEADER_GAP,
} from "../sidebarMetrics/sidebarMetrics";
import { SidebarSectionHeader } from "../sidebarProjects/SidebarSectionHeader";
import { AllProjectsIcon } from "../sidebarProjects/sidebarProjectIcons";
import {
  RUN_COUNT_PILL,
  RunCountNumbers,
  onLightRunCountGroup,
  runCountSummary,
} from "../sidebarThreadRow/runCountBadge";
import {
  SidebarListRowEnd,
  sidebarListRowActionClassName,
} from "../sidebarThreadRow/sidebarListRow";
import {
  markSidebarComputerRouteRevealed,
  selectSidebarComputer,
  useSidebarComputerSelection,
} from "./sidebarComputerSelection";
import { computerRunCountGroups, computerShortcutChoice } from "./sidebarComputers.logic";
import {
  COMPUTER_STATUS_DOT_CLASS,
  useSidebarComputers,
  type SidebarComputer,
} from "./useSidebarComputers";
import "./sidebarComputers.css";

const OPEN_STORAGE_KEY = "upcomputer:sidebar-computers-open";

const isMac = typeof navigator !== "undefined" && isMacPlatform(navigator.platform);

/** A computer's machine icon with its status dot; All computers shows four tiles. */
export function ComputerIcon(props: { readonly computer: SidebarComputer | null }) {
  const { computer } = props;
  if (computer === null) return <AllProjectsIcon />;
  return (
    <span className={cn("relative flex shrink-0 items-center justify-center", SIDEBAR_ICON_SIZE)}>
      <EnvironmentMachineIcon
        kind={computer.machine}
        data-computer-status-cutout=""
        className={SIDEBAR_ICON_SIZE}
      />
      <span
        aria-hidden
        data-computer-status={computer.status}
        className={cn(
          "absolute -right-0.5 -bottom-0.5 size-1.75 rounded-full",
          COMPUTER_STATUS_DOT_CLASS[computer.status],
        )}
      />
    </span>
  );
}

/**
 * Everything the section shows and does, shared by the sidebar section and the
 * compact pill: the computers, the shortcuts, and following the open thread to
 * its computer.
 */
function useComputers() {
  const selection = useSidebarComputerSelection();
  const computers = useSidebarComputers(selection.shown ? selection.computerIds : []);
  const pageOpen = useOpenComputerPageId() !== null;
  const openPage = useStableCallback(useOpenComputerPage());
  const { choice, routeKey, revealsRoute, computerIds, shown } = selection;
  const selected =
    choice === "all"
      ? null
      : (computers.find((computer) => computer.environmentId === choice) ?? null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records the followed route in the selection store, so a later pick holds while that thread stays open
  useEffect(() => {
    if (!shown || routeKey === null) return;
    markSidebarComputerRouteRevealed(routeKey, revealsRoute ? choice : null);
  }, [choice, revealsRoute, routeKey, shown]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for the window-wide computer shortcuts
  useEffect(() => {
    if (!shown) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const next = computerShortcutChoice(event, computerIds, isMac);
      if (next === null) return;
      event.preventDefault();
      selectSidebarComputer(next);
      if (pageOpen && next !== "all") openPage(next);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [computerIds, openPage, pageOpen, shown]);

  return { shown, choice, computers, selected };
}

/** A tooltip for icon-only forms, where the row's counts and info button are hidden. */
function compactLabel(computer: SidebarComputer, translate: (label: string) => string): string {
  const groups = computerRunCountGroups(computer.counts);
  return [
    computer.name,
    computer.description,
    groups.length > 0 ? runCountSummary(groups, translate) : null,
  ]
    .filter((part): part is string => part !== null)
    .join("\n");
}

/**
 * The narrow sidebar's pill over a computer's icon, the look of a bot's run pill. A 40px
 * target has room for a few numbers only, so it shows what needs the person: approvals,
 * input and unseen failures.
 */
function ComputerCountPill(props: { readonly computer: SidebarComputer }) {
  const groups = computerRunCountGroups({ ...props.computer.counts, working: 0 });
  if (groups.length === 0) return null;
  return (
    <span
      aria-hidden
      data-computer-count-pill={props.computer.environmentId}
      className={cn("pointer-events-none", RUN_COUNT_PILL)}
    >
      <RunCountNumbers groups={groups.map(onLightRunCountGroup)} />
    </span>
  );
}

/**
 * The sidebar's Computers section, above Projects: All computers, this
 * computer, then the others. The selected row filters the sidebar, Bots,
 * Tasks and Workers. Only shown once a second computer is saved or connected.
 */
export function SidebarComputersSection() {
  const gt = useGT();
  const { shown, choice, computers, selected } = useComputers();
  const [open, setOpen] = useLocalStorage(OPEN_STORAGE_KEY, true, Schema.Boolean);
  if (!shown) return null;
  return (
    <div
      data-sidebar-computers=""
      // A picked computer that cannot connect: `sidebarComputers.css` dims its cached rows.
      data-stale={selected?.stale === true}
    >
      <Collapsible open={open}>
        <div className={SIDEBAR_SECTION_GAP}>
          <SidebarSectionHeader
            title={
              open || selected === null ? gt`Computers` : gt`Computers · ${{ name: selected.name }}`
            }
            open={open}
            onToggle={() => setOpen(!open)}
            testId="sidebar-computers-toggle"
          />
        </div>
        {/* Each count pill rises above its compact target, over the panel's top edge. */}
        <CollapsiblePanel className="[[data-sidebar-compact=true]_&]:overflow-visible">
          <div className={cn(SIDEBAR_SECTION_HEADER_GAP, SIDEBAR_MENU_SCOPE)}>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarCompactTooltip label={gt`All computers`}>
                  <SidebarMenuButton
                    data-computer="all"
                    data-track="sidebar.computer"
                    isActive={choice === "all"}
                    onClick={() => selectSidebarComputer("all")}
                  >
                    <AllProjectsIcon />
                    <span className="flex-1 truncate">
                      <T>All computers</T>
                    </span>
                  </SidebarMenuButton>
                </SidebarCompactTooltip>
              </SidebarMenuItem>
              {computers.map((computer) => (
                <SidebarMenuItem key={computer.environmentId}>
                  <ComputerRow
                    computer={computer}
                    showsAll={choice === "all"}
                    isActive={choice === computer.environmentId}
                  />
                  {/* Placed as a bot's run pill: right of centre, moving left rather than past the column. */}
                  <span className="pointer-events-none absolute -top-[7px] left-[calc(50%-20px)] hidden w-16 [[data-sidebar-compact=true]_&]:flex">
                    <span className="basis-9" />
                    <ComputerCountPill computer={computer} />
                  </span>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </div>
  );
}

/**
 * One computer. Its info button opens the computer's page, and the sidebar follows there unless
 * it shows All computers. While such a page is open, clicking a computer shows its page too.
 */
function ComputerRow(props: {
  readonly computer: SidebarComputer;
  readonly showsAll: boolean;
  readonly isActive: boolean;
}) {
  const { computer, showsAll, isActive } = props;
  const gt = useGT();
  const m = useMessages();
  const openPageId = useOpenComputerPageId();
  const openPage = useOpenComputerPage();
  const pageOpen = openPageId === computer.environmentId;
  const groups = computerRunCountGroups(computer.counts);
  const select = () => {
    selectSidebarComputer(computer.environmentId);
    if (openPageId !== null && !pageOpen) openPage(computer.environmentId);
  };
  return (
    <SidebarCompactTooltip label={compactLabel(computer, m)}>
      <SidebarMenuButton
        isActive={isActive}
        data-computer={computer.environmentId}
        data-track="sidebar.computer"
        render={
          <div role="button" tabIndex={0} aria-pressed={isActive} className="group/sidebar-row" />
        }
        onClick={(event) => {
          if ((event.target as Element).closest("button") === null) select();
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          select();
        }}
      >
        <ComputerIcon computer={computer} />
        <span className={cn("flex-1 truncate", computer.stale && "opacity-55")}>
          {computer.name}
        </span>
        <SidebarListRowEnd
          pinned={pageOpen}
          action={
            <SharedTooltipTrigger
              label={gt`Activity and details`}
              side="right"
              render={
                <button
                  type="button"
                  aria-label={gt`Activity and details of ${{ name: computer.name }}`}
                  aria-current={pageOpen ? "page" : undefined}
                  data-computer-info={computer.environmentId}
                  data-track="sidebar.computer-page"
                  className={cn(
                    sidebarListRowActionClassName(pageOpen),
                    pageOpen && "text-sidebar-foreground",
                  )}
                  onClick={() => {
                    if (!showsAll) selectSidebarComputer(computer.environmentId);
                    openPage(computer.environmentId);
                  }}
                />
              }
            >
              <InfoIcon />
            </SharedTooltipTrigger>
          }
        >
          {groups.length > 0 ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <span
                    className="inline-flex items-center gap-1 opacity-80"
                    aria-label={runCountSummary(groups, m)}
                  />
                }
              >
                <RunCountNumbers groups={groups} />
              </TooltipTrigger>
              <TooltipPopup side="top">{runCountSummary(groups, m)}</TooltipPopup>
            </Tooltip>
          ) : null}
        </SidebarListRowEnd>
      </SidebarMenuButton>
    </SidebarCompactTooltip>
  );
}
