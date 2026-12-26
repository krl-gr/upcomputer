import { isMacPlatform } from "@t3tools/shared/keybindings";
import { useNavigate } from "@tanstack/react-router";
import { T, useMessages } from "gt-react";

import { WorkspacePageContainer } from "../components/WorkspacePageContainer";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { Button } from "../components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../components/ui/empty";
import { SidebarInset } from "../components/ui/sidebar";
import { isElectron } from "../env";
import { ComputerIcon } from "../sidebarComputers/SidebarComputersSection";
import { useSidebarComputerSelection } from "../sidebarComputers/sidebarComputerSelection";
import {
  computerRunCountGroups,
  computerShortcutLabel,
} from "../sidebarComputers/sidebarComputers.logic";
import { useSidebarComputers, type SidebarComputer } from "../sidebarComputers/useSidebarComputers";
import { runCountSummary } from "../sidebarThreadRow/runCountBadge";
import { textDirection } from "../textDirection";
import { ComputerFacts } from "./ComputerFacts";
import { ComputerNotices } from "./ComputerNotice";
import { computerReach } from "./computerPage.logic";
import { useOpenComputerPageId } from "./computerPageRoute";
import { ComputerVitals } from "./ComputerVitals";
import { ComputerWorkloads, LastSeenWorkloads } from "./ComputerWorkloads";
import { useComputerActivity } from "./useComputerActivity";

const isMac = typeof navigator !== "undefined" && isMacPlatform(navigator.platform);

export default function ComputerPage() {
  const environmentId = useOpenComputerPageId();
  const { computerIds } = useSidebarComputerSelection();
  const computer = useSidebarComputers(environmentId === null ? [] : [environmentId])[0];
  const index = environmentId === null ? -1 : computerIds.indexOf(environmentId);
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
  const m = useMessages();
  const activity = useComputerActivity(computer);
  const reach = computerReach(computer.presentation.connection);
  const groups = computerRunCountGroups(computer.counts);
  const summary = groups.length > 0 ? runCountSummary(groups, m) : null;
  return (
    <>
      <ComputerPageHeader computer={computer} live={reach === "live"} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <WorkspacePageContainer className="@container gap-8">
          <ComputerNotices computer={computer} reach={reach} pressure={activity.pressure} />
          {reach === "away" ? (
            <LastSeenWorkloads environmentId={computer.environmentId} />
          ) : (
            <>
              <ComputerVitals activity={activity} />
              <ComputerWorkloads
                environmentId={computer.environmentId}
                activity={activity}
                summary={summary}
              />
            </>
          )}
          <ComputerFacts
            computer={computer}
            live={reach === "live"}
            shortcut={shortcut}
            power={activity.telemetry?.power ?? null}
          />
        </WorkspacePageContainer>
      </div>
    </>
  );
}

function ComputerPageHeader(props: { readonly computer: SidebarComputer; readonly live: boolean }) {
  const { computer, live } = props;
  const navigate = useNavigate();
  return (
    <WorkspacePageHeader electron={isElectron}>
      <ComputerIcon computer={computer} />
      <h1 className="flex min-w-0 items-baseline gap-2 text-sm">
        <span dir={textDirection(computer.name)} className="truncate font-medium">
          {computer.name}
        </span>
        <span className="truncate text-xs text-muted-foreground">{computer.description}</span>
      </h1>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {!live ? null : (
          <Button
            size="sm"
            variant="ghost-muted"
            onClick={() =>
              void navigate({
                to: "/settings/diagnostics",
                search: { machine: computer.environmentId },
              })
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
