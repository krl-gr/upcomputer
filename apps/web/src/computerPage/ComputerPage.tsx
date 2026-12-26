import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isMacPlatform } from "@t3tools/shared/keybindings";
import { useNavigate } from "@tanstack/react-router";
import { T } from "gt-react";

import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { Button } from "../components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../components/ui/empty";
import { SidebarInset } from "../components/ui/sidebar";
import { isElectron } from "../env";
import { useSidebarComputerSelection } from "../sidebarComputers/sidebarComputerSelection";
import { computerShortcutLabel } from "../sidebarComputers/sidebarComputers.logic";
import { useSidebarComputers, type SidebarComputer } from "../sidebarComputers/useSidebarComputers";
import { serverEnvironment } from "../state/server";
import { AboutCard, AboutLine, ProvidersCard, SimulatorsCard } from "./ComputerFacts";
import { ComputerHero } from "./ComputerHero";
import { ComputerNotices } from "./ComputerNotice";
import { computerReach, heatOf } from "./computerPage.logic";
import { useOpenComputerPageId } from "./computerPageRoute";
import { ComputerVitals } from "./ComputerVitals";
import { LastSeenCard, RunningCard } from "./ComputerWorkloads";
import { useComputerActivity } from "./useComputerActivity";

const isMac = typeof navigator !== "undefined" && isMacPlatform(navigator.platform);

export default function ComputerPage() {
  const environmentId = useOpenComputerPageId();
  const { computerIds, shown } = useSidebarComputerSelection();
  const computer = useSidebarComputers(environmentId === null ? [] : [environmentId])[0];
  // The shortcuts belong to the Computers section, which one computer does not have.
  const index = environmentId === null || !shown ? -1 : computerIds.indexOf(environmentId);
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-hidden overscroll-y-none">
      {computer === undefined ? (
        <>
          <WorkspacePageHeader electron={isElectron} />
          <Empty>
            <EmptyHeader>
              <EmptyTitle>
                <T>This computer is not connected</T>
              </EmptyTitle>
              <EmptyDescription>
                <T>It was removed or switched off in Connections.</T>
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </>
      ) : (
        <ComputerView
          key={computer.environmentId}
          computer={computer}
          shortcut={index < 0 ? null : computerShortcutLabel(index + 1, isMac)}
        />
      )}
    </SidebarInset>
  );
}

function ComputerView(props: {
  readonly computer: SidebarComputer;
  readonly shortcut: string | null;
}) {
  const { computer, shortcut } = props;
  const { environmentId } = computer;
  const activity = useComputerActivity(computer);
  const reach = computerReach(computer.presentation.connection);
  const updating =
    useAtomValue(serverEnvironment.updateStateAtom(environmentId)).status === "running";
  const power = activity.telemetry?.power ?? null;
  const notices = (
    <ComputerNotices computer={computer} reach={reach} updating={updating} activity={activity} />
  );
  return (
    <>
      <ComputerPageHeader environmentId={environmentId} live={reach === "live"} />
      <div
        data-computer-page=""
        className="@container scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto"
      >
        <ComputerHero computer={computer} reach={reach} updating={updating} activity={activity} />
        {reach === "away" ? (
          <>
            <div className="mx-auto grid max-w-[928px] gap-3 px-6 pb-5 @min-[901px]:grid-cols-2 @min-[901px]:px-8">
              {notices}
              <LastSeenCard environmentId={environmentId} />
              <ProvidersCard environmentId={environmentId} live={false} />
            </div>
            <AboutLine computer={computer} shortcut={shortcut} />
          </>
        ) : (
          // One column when narrow: the columns dissolve and each card's order takes over.
          <div className="mx-auto grid max-w-[1112px] grid-cols-2 gap-3 px-6 pb-6 @min-[901px]:grid-cols-[minmax(0,43fr)_minmax(0,57fr)] @min-[901px]:px-8 @min-[901px]:pb-8">
            {notices}
            <div className="contents min-w-0 flex-col gap-3 @min-[901px]:flex">
              {activity.hostFailed ? (
                <p className="col-span-2 rounded-xl border border-border bg-card px-4 py-3.5 text-sm text-muted-foreground">
                  <T>This computer did not report its CPU, memory and disk.</T>
                </p>
              ) : (
                // Its rows keep their height, so opening a chat beside them moves nothing here.
                <div className="contents auto-rows-[minmax(198px,auto)] grid-cols-2 gap-3 @min-[901px]:grid">
                  <ComputerVitals activity={activity} />
                </div>
              )}
              <SimulatorsCard environmentId={environmentId} />
            </div>
            <div className="contents min-w-0 flex-col gap-3 @min-[901px]:flex">
              <RunningCard environmentId={environmentId} activity={activity} />
              <ProvidersCard environmentId={environmentId} live />
              <AboutCard
                computer={computer}
                shortcut={shortcut}
                power={heatOf(power) === null ? power : null}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function ComputerPageHeader(props: {
  readonly environmentId: EnvironmentId;
  readonly live: boolean;
}) {
  const { environmentId, live } = props;
  const navigate = useNavigate();
  return (
    <WorkspacePageHeader electron={isElectron}>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {!live ? null : (
          <Button
            size="sm"
            variant="ghost-muted"
            onClick={() =>
              void navigate({ to: "/settings/diagnostics", search: { machine: environmentId } })
            }
          >
            <T>Diagnostics</T>
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost-muted"
          onClick={() => void navigate({ to: "/settings/connections" })}
        >
          <T>Connections</T>
        </Button>
      </div>
    </WorkspacePageHeader>
  );
}
