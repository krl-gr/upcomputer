import { useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, CalendarClockIcon, ListTodoIcon, ShapesIcon } from "lucide-react";
import { useGT, useMessages } from "gt-react";

import {
  ToggleGroup,
  ToggleGroupItem,
} from "../../../../../apps/web/src/components/ui/toggle-group.tsx";
import { formatRelativeTimeLabel } from "../../../../../apps/web/src/timestampFormat.ts";
import { HeaderSwitchLabel } from "../../planner/ui/HeaderSwitchLabel.tsx";
import { ListEmptyState } from "../../ui/ListEmptyState.tsx";
import { ProjectFilterSelect } from "../../ui/ProjectFilterSelect.tsx";
import { ProjectIconCell, ProjectIconHeader } from "../../ui/ProjectIconCell.tsx";
import { TaskTagChips } from "../../ui/TaskTagChips.tsx";
import { useSidebarProjectSnapshots } from "../../ui/useWorkspaceData.ts";
import { WorkspaceViewLayout } from "../../ui/WorkspaceViewLayout.tsx";
import { type Artifact, currentVersion } from "../model.ts";
import { variants } from "../prototype/store.ts";
import { ArtifactAuthor, ArtifactUpdating } from "./ArtifactAuthor.tsx";
import { ArtifactFilterRow, ArtifactSearch } from "./ArtifactFilterControls.tsx";
import { ArtifactVersionBadge } from "./ArtifactRow.tsx";
import { ArtifactViewer } from "./ArtifactViewer.tsx";
import { useArtifactFilters, useArtifactList, useArtifactProjects } from "./useArtifactList.ts";

const NO_TAGS: ReadonlySet<string> = new Set();

/** /artifacts lists every artifact; `?artifact=<id>` shows one across the whole page. */
export default function ArtifactsRoute() {
  const navigate = useNavigate();
  const gt = useGT();
  const id = useLocation({
    select: (location) => (location.search as Record<string, unknown>).artifact,
  });
  const back = () => void navigate({ to: "/artifacts", search: {} } as never);
  if (typeof id === "string" && id) {
    return (
      <ArtifactViewer
        artifactId={id}
        renderHeader={(header, body) => (
          <WorkspaceViewLayout
            leadingAction={{
              ariaLabel: gt`Back to artifacts`,
              icon: <ArrowLeftIcon />,
              onClick: back,
            }}
            toolbar={header}
            inset={false}
            onNavigateBack={back}
          >
            <div className="flex min-h-0 flex-1 border-t border-border/60">{body}</div>
          </WorkspaceViewLayout>
        )}
      />
    );
  }
  return (
    <ArtifactsTable
      onOpen={(id) => void navigate({ to: "/artifacts", search: { artifact: id } } as never)}
    />
  );
}

function ArtifactsTable(props: { readonly onOpen: (id: string) => void }) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const [filters, setFilters] = useArtifactFilters("page");
  const [projectKey, setProjectKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const groups = useSidebarProjectSnapshots();
  const projects = useArtifactProjects();
  const projectName = groups.find((group) => group.projectKey === projectKey)?.displayName ?? null;
  const list = useArtifactList(filters, projectName, query);
  const row = (artifact: Artifact) => {
    const latest = currentVersion(artifact);
    return (
      <tr
        key={artifact.id}
        className="cursor-pointer border-b border-border transition-colors hover:bg-muted/20"
        onClick={() => props.onOpen(artifact.id)}
        data-artifact-row={artifact.id}
      >
        {projectName === null ? (
          <ProjectIconCell
            project={projects.get(artifact.projectName)?.favicon ?? null}
            name={artifact.projectName}
          />
        ) : null}
        <td className="max-w-0 py-4 pr-4">
          <button
            type="button"
            className="block max-w-full truncate text-left font-medium text-foreground hover:underline"
          >
            {artifact.title}
          </button>
        </td>
        <td className="px-4 py-3">
          <TaskTagChips tags={artifact.tags} triggerTags={NO_TAGS} />
        </td>
        <td className="px-4 py-3 text-muted-foreground">
          {artifact.updating ? (
            <ArtifactUpdating name={artifact.updating.name} next={latest.number + 1} />
          ) : (
            <span className="flex min-w-0 items-center gap-1.5">
              <ArtifactAuthor author={latest.author} size={16} className="text-foreground" />
              <span className="shrink-0">
                {formatRelativeTimeLabel(latest.createdAt, undefined, m)}
              </span>
            </span>
          )}
        </td>
        <td className="py-3 pl-4 text-right">
          <ArtifactVersionBadge artifact={artifact} />
        </td>
      </tr>
    );
  };
  const toolbar = (
    <>
      <span className="flex-1" />
      <ArtifactSearch className="w-52 shrink-0" value={query} onChange={setQuery} />
      <ProjectFilterSelect projectGroups={groups} value={projectKey} onChange={setProjectKey} />
      <ArtifactFilterRow filters={filters} onFiltersChange={setFilters} tags={list.tags} />
    </>
  );
  return (
    <WorkspaceViewLayout
      {...(variants.nav === "tasks"
        ? { switches: <SectionSwitchWithArtifacts /> }
        : { title: gt`Artifacts` })}
      toolbar={toolbar}
      onNavigateBack={() => void navigate({ to: "/" } as never)}
    >
      {list.artifacts.length === 0 ? (
        <ListEmptyState title={gt`No artifacts match the current filters`} />
      ) : (
        <div className="py-6">
          <table className="w-full min-w-[920px] border-collapse text-left text-sm">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                {projectName === null ? <ProjectIconHeader /> : null}
                <th className="max-w-0 py-3 pr-4 font-medium">{gt`Title`}</th>
                <th className="w-56 px-4 py-3 font-medium">{gt`Tags`}</th>
                <th className="w-64 px-4 py-3 font-medium">{gt`Updated`}</th>
                <th className="w-px py-3 pl-4 text-right font-medium">{gt`Version`}</th>
              </tr>
            </thead>
            <tbody>{list.artifacts.map(row)}</tbody>
          </table>
        </div>
      )}
    </WorkspaceViewLayout>
  );
}

/** Option D1 B only: Artifacts as a third section of the Tasks page. */
function SectionSwitchWithArtifacts() {
  const gt = useGT();
  const navigate = useNavigate();
  return (
    <ToggleGroup
      aria-label={gt`Tasks, automations or artifacts`}
      variant="segmented-outline"
      value={["artifacts"]}
      onValueChange={(value) => {
        if (value[0] && value[0] !== "artifacts") void navigate({ to: "/tasks" } as never);
      }}
    >
      <ToggleGroupItem value="tasks">
        <HeaderSwitchLabel icon={ListTodoIcon} label={gt`Tasks`} compactBelow="workersHeader" />
      </ToggleGroupItem>
      <ToggleGroupItem value="automations">
        <HeaderSwitchLabel
          icon={CalendarClockIcon}
          label={gt`Automations`}
          compactBelow="workersHeader"
        />
      </ToggleGroupItem>
      <ToggleGroupItem value="artifacts">
        <HeaderSwitchLabel icon={ShapesIcon} label={gt`Artifacts`} compactBelow="workersHeader" />
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
