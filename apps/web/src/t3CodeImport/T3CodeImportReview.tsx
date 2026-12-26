import type { T3CodeProject } from "@t3tools/contracts/t3CodeImport";
import { part, plural, T, useGT, Var } from "gt-react";
import { ChevronDownIcon, FolderIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { RelativeTime } from "../components/RelativeTime";
import { InlineButton } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { cn } from "../lib/utils";
import {
  importableProjects,
  selectedCounts,
  type T3CodeData,
  type T3CodeSelection,
} from "./t3CodeImport.logic";
import { useT3CodeImportText } from "./useT3CodeImportText";

const PROJECTS_SHOWN = 4;

/** What will be copied, and from where. The dialog and the first-run page share it. */
export function T3CodeImportReview({
  data,
  selection,
  onSelectionChange,
  onChangeFolder,
}: {
  readonly data: T3CodeData;
  readonly selection: T3CodeSelection;
  readonly onSelectionChange: (selection: T3CodeSelection) => void;
  readonly onChangeFolder: () => void;
}) {
  const gt = useGT();
  const text = useT3CodeImportText();
  const rows = importableProjects(data);
  const available = rows.filter((project) => project.state !== "missing");
  const picked = selectedCounts(data, selection);
  const joins = rows.some((project) => project.state === "here");
  const again = data.importedAt !== null;

  const threadsLine = again
    ? text.newThreads(picked.threads)
    : picked.projects > 0 && picked.projects < rows.length
      ? gt`${{ count: picked.projects }} of ${{ projects: text.projects(rows.length) }}, ${{ threads: text.threads(picked.threads) }}`
      : gt`${{ projects: text.projects(picked.projects) }}, ${{ threads: text.threads(picked.threads) }}`;

  return (
    <div className="space-y-3 text-start">
      <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        <FolderIcon aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">
          <span className="text-foreground/80">{data.folder}</span>
          {" · "}
          <T>
            last used <Var>{<RelativeTime timestamp={data.lastUsedAt} />}</Var>
          </T>
        </span>
        <span className="ms-auto shrink-0">
          <InlineButton tone="muted" onClick={onChangeFolder} data-t3-code-import="change-folder">
            <T>Change folder</T>
          </InlineButton>
        </span>
      </div>

      <div className="divide-y divide-border/60 rounded-xl border border-border/70 bg-card/40">
        <Choice
          label={gt`Projects and threads`}
          checked={picked.projects > 0}
          indeterminate={picked.projects > 0 && picked.projects < available.length}
          detail={
            joins && !again
              ? gt`${{ counts: threadsLine }}. Projects you already have here get the threads added.`
              : threadsLine
          }
          onChange={(checked) =>
            onSelectionChange({
              ...selection,
              projectIds: new Set(checked ? available.map((project) => project.id) : []),
            })
          }
        >
          <ProjectList
            projects={rows}
            again={again}
            selected={selection.projectIds}
            onToggle={(id, checked) => {
              const projectIds = new Set(selection.projectIds);
              if (checked) projectIds.add(id);
              else projectIds.delete(id);
              onSelectionChange({ ...selection, projectIds });
            }}
          />
        </Choice>
        {data.settings === null ? null : (
          <Choice
            label={gt`Settings`}
            checked={selection.settings}
            detail={
              data.settings.keptHere > 0
                ? gt`Models, Git, appearance and more. What you already changed here stays as it is.`
                : gt`Models, Git, appearance and more.`
            }
            onChange={(settings) => onSelectionChange({ ...selection, settings })}
          />
        )}
        {data.shortcuts === null ? null : (
          <Choice
            label={gt`Keyboard shortcuts`}
            checked={selection.shortcuts}
            detail={
              data.shortcuts.keptHere > 0
                ? gt`The ones you changed. Shortcuts you already set here stay as they are.`
                : gt`The ones you changed.`
            }
            onChange={(shortcuts) => onSelectionChange({ ...selection, shortcuts })}
          />
        )}
      </div>

      <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
        {again ? (
          <T>Threads you already imported are not copied twice.</T>
        ) : (
          <T>
            Settled threads arrive archived. Running work, scheduled prompts, sign-ins and API keys
            stay in T3 Code.
          </T>
        )}
      </p>
    </div>
  );
}

function Choice({
  label,
  detail,
  checked,
  indeterminate = false,
  onChange,
  children,
}: {
  readonly label: string;
  readonly detail: string;
  readonly checked: boolean;
  readonly indeterminate?: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="px-3.5 py-3">
      <div className="flex items-start gap-3">
        <span className="flex h-5 items-center">
          <Checkbox
            id={id}
            checked={checked}
            indeterminate={indeterminate}
            onCheckedChange={(next) => onChange(next)}
          />
        </span>
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
          <span className="block text-sm leading-5 font-medium text-foreground">{label}</span>
          <span className="mt-0.5 block text-pretty text-xs leading-normal text-muted-foreground">
            {detail}
          </span>
        </label>
      </div>
      {children}
    </div>
  );
}

function ProjectList({
  projects,
  again,
  selected,
  onToggle,
}: {
  readonly projects: ReadonlyArray<T3CodeProject>;
  readonly again: boolean;
  readonly selected: ReadonlySet<string>;
  readonly onToggle: (id: string, checked: boolean) => void;
}) {
  const gt = useGT();
  const [all, setAll] = useState(false);
  // One hidden row would cost the same height as the button that shows it.
  const hiddenMissing = projects
    .slice(PROJECTS_SHOWN)
    .filter((project) => project.state === "missing").length;
  const shown = all || projects.length <= PROJECTS_SHOWN + 1 ? projects.length : PROJECTS_SHOWN;
  return (
    <ul className="mt-2 -mb-1 ms-3 sm:ms-7">
      {projects.slice(0, shown).map((project) => (
        <ProjectRow
          key={project.id}
          project={project}
          again={again}
          checked={selected.has(project.id)}
          onChange={(checked) => onToggle(project.id, checked)}
        />
      ))}
      {shown < projects.length ? (
        <li className="flex h-8 items-center">
          <InlineButton
            tone="muted"
            onClick={() => setAll(true)}
            data-t3-code-import="show-all-projects"
          >
            <span className="text-xs">{gt`Show ${{ count: projects.length - shown }} more`}</span>
            <ChevronDownIcon aria-hidden className="size-3.5" />
          </InlineButton>
          {hiddenMissing > 0 ? (
            <span className="ms-1.5 text-xs text-muted-foreground">
              {"· "}
              {gt`${plural({ count: hiddenMissing }, { one: "1 folder not found", other: part`${{ count: hiddenMissing }} folders not found` })}`}
            </span>
          ) : null}
        </li>
      ) : null}
    </ul>
  );
}

function ProjectRow({
  project,
  again,
  checked,
  onChange,
}: {
  readonly project: T3CodeProject;
  readonly again: boolean;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  const gt = useGT();
  const text = useT3CodeImportText();
  const missing = project.state === "missing";
  const count = again ? text.newThreads(project.threads) : text.threads(project.threads);
  return (
    <li>
      <label className="flex h-8 cursor-pointer items-center gap-2 pointer-coarse:h-10">
        <Checkbox checked={checked} onCheckedChange={(next) => onChange(next)} />
        <span
          className={cn(
            "min-w-0 truncate text-sm max-sm:flex-1",
            checked ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {project.title}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground/80 max-sm:hidden">
          {project.path}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {missing
            ? gt`Folder not found`
            : project.state === "here" && !again
              ? gt`Already here · ${{ threads: count }}`
              : count}
        </span>
      </label>
    </li>
  );
}
