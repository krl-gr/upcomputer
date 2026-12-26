import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";

import { EnvironmentMachineIcon } from "../../../../apps/web/src/components/EnvironmentMachineIcon.tsx";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../../apps/web/src/components/ui/select.tsx";
import { computerName } from "../../../../apps/web/src/sidebarComputers/useSidebarComputers.ts";
import {
  useEnvironment,
  useEnvironmentMachines,
  usePrimaryEnvironmentId,
} from "../../../../apps/web/src/state/environments.ts";
import { DETAIL_SELECT_TRIGGER_CLASS, DetailSidebarRow } from "./DetailSidebar.tsx";
import { useLinkedComputers } from "./useLinkedComputers.ts";

/**
 * The computer a worker's runs work on, in its settings. Shows only when there is a choice:
 * without a linked computer, all runs work on the one with the worker.
 */
export function WorkerRunsOnRow(props: {
  readonly environmentId: EnvironmentId;
  readonly runOn: EnvironmentId | null;
  readonly editable: boolean;
  readonly onChange: (runOn: EnvironmentId | null) => void;
}) {
  const gt = useGT();
  const { environmentId, runOn } = props;
  const home = useEnvironment(environmentId);
  const primaryId = usePrimaryEnvironmentId();
  const machines = useEnvironmentMachines();
  const { names: links, status } = useLinkedComputers(environmentId, runOn);
  if (links.size === 0 && runOn === null) return null;

  const computers = [
    {
      id: environmentId,
      name: home ? computerName(home, primaryId, gt) : gt`This computer`,
    },
    ...[...links]
      .map(([id, name]) => ({ id, name }))
      .toSorted((left, right) => left.name.localeCompare(right.name)),
  ];
  const chosenId = runOn ?? environmentId;
  const chosen = computers.find(({ id }) => id === chosenId);
  const label = (computer: { readonly id: EnvironmentId; readonly name: string }) => (
    <span className="flex min-w-0 items-center gap-2">
      <EnvironmentMachineIcon
        kind={machines.get(computer.id) ?? "server"}
        className="size-4 shrink-0 text-muted-foreground"
      />
      <span className="truncate">{computer.name}</span>
    </span>
  );
  const value = chosen ? (
    label(chosen)
  ) : (
    <span className="truncate text-muted-foreground">
      {status === "loading"
        ? null
        : status === "ready"
          ? gt`Computer no longer linked`
          : gt`Another computer`}
    </span>
  );
  return (
    <DetailSidebarRow label={gt`Runs on`} controlSelector={props.editable ? "button" : undefined}>
      {props.editable ? (
        <Select
          value={chosenId}
          onValueChange={(next) => {
            if (next !== null && next !== chosenId)
              props.onChange(next === environmentId ? null : next);
          }}
        >
          <SelectTrigger
            className={DETAIL_SELECT_TRIGGER_CLASS}
            variant="ghost"
            aria-label={gt`Computer the worker runs on`}
          >
            <SelectValue>{value}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {computers.map((computer) => (
              <SelectItem key={computer.id} value={computer.id}>
                {label(computer)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      ) : (
        value
      )}
    </DetailSidebarRow>
  );
}

/** The linked computer a task's newest run works on, in the task's Details. */
export function TaskRunsOnRow(props: {
  readonly environmentId: EnvironmentId;
  readonly computerId: EnvironmentId;
}) {
  const gt = useGT();
  const { names, status } = useLinkedComputers(props.environmentId, props.computerId);
  // The link may be gone while this app still has its own connection to that computer.
  const own = useEnvironment(props.computerId);
  return (
    <DetailSidebarRow label={gt`Runs on`}>
      <span className="truncate">
        {names.get(props.computerId) ??
          own?.label ??
          (status === "loading" ? null : gt`Another computer`)}
      </span>
    </DetailSidebarRow>
  );
}
