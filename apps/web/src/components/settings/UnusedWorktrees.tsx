import { useAtomValue } from "@effect/atom-react";
import { plainErrorSentence } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  StorageCleanupReport,
  StorageCleanupUnusedWorktreeKind,
} from "@t3tools/contracts/settings";
import { msg, part, plural, T, useGT, useMessages } from "gt-react";
import { useState } from "react";

import { formatBytes } from "../../lib/formatBytes";
import { environmentAtomList, environmentIdsKey } from "../../state/environmentAtomList";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { errorToastDescription } from "../errors/ErrorDetails";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { SettingsGroup } from "./SettingsGroup";
import { SettingsRow } from "./settingsLayout";

const removePermissionsAtom = environmentAtomList(
  "web-remove-unused-worktree-permissions",
  serverEnvironment.removeUnusedWorktree.permissionAtom,
);

const FOLDER_KINDS = {
  "git-worktree": { label: msg("Git worktree"), badge: "secondary" },
  "scratch-folder": { label: msg("Scratch folder"), badge: "warning" },
  "plain-folder": { label: msg("Plain folder"), badge: "warning" },
} as const satisfies Record<StorageCleanupUnusedWorktreeKind, unknown>;

interface UnusedWorktree {
  readonly key: string;
  readonly environmentId: EnvironmentId;
  readonly machine: string;
  readonly path: string;
  readonly name: string;
  readonly bytes: number | null;
  readonly folderKind: StorageCleanupUnusedWorktreeKind;
  /** The machine's server can remove it; an older one only lists it. */
  readonly removable: boolean;
  readonly allowed: boolean;
}

interface Confirmation {
  readonly item: UnusedWorktree;
  readonly folderKind: StorageCleanupUnusedWorktreeKind;
  readonly warnings: ReadonlyArray<string>;
}

/** Folders in the worktree directories that no thread uses, each with its own Remove. */
export function UnusedWorktrees({
  machines,
}: {
  readonly machines: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly label: string;
    readonly report: StorageCleanupReport | null;
    readonly canRemove: boolean;
  }>;
}) {
  const gt = useGT();
  const m = useMessages();
  const permissions = useAtomValue(
    removePermissionsAtom(environmentIdsKey(machines.map((machine) => machine.environmentId))),
  );
  const remove = useAtomCommand(serverEnvironment.removeUnusedWorktree);
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  const [bulk, setBulk] = useState<{ readonly current: number; readonly total: number } | null>(
    null,
  );
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const items = machines.flatMap((machine, index) =>
    (machine.report?.entries ?? [])
      .flatMap((entry): UnusedWorktree[] =>
        entry.unused && entry.outcome === "kept" && entry.path !== null
          ? [
              {
                key: `${machine.environmentId}:${entry.path}`,
                environmentId: machine.environmentId,
                machine: machine.label,
                path: entry.path,
                name: entry.path.split(/[\\/]/).findLast(Boolean) ?? entry.path,
                bytes: entry.bytes,
                folderKind: entry.unused.folderKind,
                removable: machine.canRemove,
                allowed: permissions[index] === true,
              },
            ]
          : [],
      )
      .toSorted(
        (left, right) =>
          Number(left.folderKind !== "git-worktree") -
            Number(right.folderKind !== "git-worktree") || (right.bytes ?? 0) - (left.bytes ?? 0),
      ),
  );
  if (items.length === 0) return null;
  const worktrees = items.filter((item) => item.removable && item.folderKind === "git-worktree");
  const removableWorktrees = worktrees.filter((item) => item.allowed);

  const requestRemoval = async (item: UnusedWorktree, force: boolean) => {
    setRemoving((current) => new Set([...current, item.key]));
    const result = await remove({
      environmentId: item.environmentId,
      input: { path: item.path, ...(force ? { force } : {}) },
    });
    setRemoving((current) => new Set([...current].filter((key) => key !== item.key)));
    return result;
  };

  const removeOne = async (item: UnusedWorktree, force = false) => {
    const result = await requestRemoval(item, force);
    if (result._tag !== "Success") {
      if (isAtomCommandInterrupted(result)) return;
      toastManager.add({
        type: "error",
        title: gt`Couldn't remove ${{ name: item.name }}`,
        description: errorToastDescription(squashAtomCommandFailure(result)),
      });
      return;
    }
    const outcome = result.value;
    if (outcome.status === "needs_confirmation") {
      setConfirmation({ item, folderKind: outcome.folderKind, warnings: outcome.warnings });
    } else if (outcome.status === "blocked") {
      toastManager.add({
        type: "error",
        title: gt`Couldn't remove ${{ name: item.name }}`,
        description: outcome.reason,
      });
    } else {
      toastManager.add({
        type: "success",
        title: gt`Removed ${{ name: item.name }}`,
        ...(outcome.bytesFreed
          ? { description: gt`${{ size: formatBytes(outcome.bytesFreed) }} recovered.` }
          : {}),
      });
    }
  };

  const removeAllClean = async () => {
    let removed = 0;
    let bytesFreed = 0;
    let unconfirmed = 0;
    const failures: string[] = [];
    // One at a time: worktrees of one repository share its Git locks.
    for (const [index, item] of removableWorktrees.entries()) {
      setBulk({ current: index + 1, total: removableWorktrees.length });
      const result = await requestRemoval(item, false);
      if (result._tag !== "Success") {
        if (isAtomCommandInterrupted(result)) break;
        failures.push(plainErrorSentence(squashAtomCommandFailure(result)));
      } else if (result.value.status === "needs_confirmation") {
        unconfirmed += 1;
      } else if (result.value.status === "blocked") {
        failures.push(result.value.reason);
      } else {
        removed += 1;
        bytesFreed += result.value.bytesFreed ?? 0;
      }
    }
    setBulk(null);
    if (removed + unconfirmed + failures.length === 0) return;
    toastManager.add({
      type: unconfirmed + failures.length > 0 ? "warning" : "success",
      title:
        removed === 0
          ? gt`No worktrees were removed`
          : gt`${plural(
              { count: removed },
              {
                one: part`Removed ${{ count: removed }} worktree`,
                other: part`Removed ${{ count: removed }} worktrees`,
              },
            )}`,
      description: [
        bytesFreed > 0 ? gt`${{ size: formatBytes(bytesFreed) }} recovered.` : null,
        unconfirmed > 0
          ? gt`${plural(
              { count: unconfirmed },
              {
                one: part`${{ count: unconfirmed }} needs confirmation. Use its Remove button.`,
                other: part`${{ count: unconfirmed }} need confirmation. Use their Remove buttons.`,
              },
            )}`
          : null,
        failures.length > 0
          ? gt`${{ count: failures.length }} couldn't be removed. ${{ reason: failures[0]! }}`
          : null,
      ]
        .filter((sentence) => sentence !== null)
        .join(" "),
    });
  };

  return (
    <>
      <SettingsGroup>
        <SettingsRow
          title={gt`Unused worktrees`}
          description={gt`No thread uses these folders. Removing a clean Git worktree keeps its branch and deletes ignored files, such as .env. Anything else asks first.`}
          control={
            worktrees.length >= 2 ? (
              <Button
                variant="outline"
                size="sm"
                disabled={bulk !== null || removing.size > 0 || removableWorktrees.length === 0}
                onClick={() => void removeAllClean()}
              >
                {bulk
                  ? gt`Removing ${{ current: bulk.current }} of ${{ total: bulk.total }}…`
                  : gt`Remove all clean`}
              </Button>
            ) : null
          }
        />
        {items.map((item) => {
          const kind = FOLDER_KINDS[item.folderKind];
          const pending = removing.has(item.key);
          return (
            <SettingsRow
              key={item.key}
              title={
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 wrap-anywhere select-text">{item.name}</span>
                  <Badge variant={kind.badge}>{m(kind.label)}</Badge>
                </span>
              }
              description={
                <>
                  {machines.length > 1 ? (
                    <span className="block text-foreground/80">{item.machine}</span>
                  ) : null}
                  <code className="block wrap-anywhere select-text">{item.path}</code>
                </>
              }
              control={
                item.bytes !== null || item.removable ? (
                  <>
                    {item.bytes !== null ? (
                      <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        {formatBytes(item.bytes)}
                      </span>
                    ) : null}
                    {item.removable ? (
                      <Button
                        variant="outline"
                        size="xs"
                        aria-label={
                          pending
                            ? gt`Removing ${{ name: item.name }}`
                            : gt`Remove ${{ name: item.name }}`
                        }
                        disabled={pending || bulk !== null || !item.allowed}
                        onClick={() => void removeOne(item)}
                      >
                        {pending ? gt`Removing…` : gt`Remove`}
                      </Button>
                    ) : null}
                  </>
                ) : null
              }
            />
          );
        })}
      </SettingsGroup>
      <AlertDialog
        open={confirmation !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
      >
        <AlertDialogPopup>
          {confirmation ? (
            <RemovalConfirmation
              confirmation={confirmation}
              onConfirm={() => {
                setConfirmation(null);
                void removeOne(confirmation.item, true);
              }}
            />
          ) : null}
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}

function RemovalConfirmation({
  confirmation: { item, folderKind, warnings },
  onConfirm,
}: {
  readonly confirmation: Confirmation;
  readonly onConfirm: () => void;
}) {
  const m = useMessages();
  const kind = FOLDER_KINDS[folderKind];
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>
          {folderKind === "git-worktree" ? (
            <T>Remove this worktree?</T>
          ) : (
            <T>Remove this folder?</T>
          )}
        </AlertDialogTitle>
        <AlertDialogDescription render={<div />}>
          <div className="space-y-3 text-start">
            <p className="text-pretty">
              {folderKind === "git-worktree" ? (
                <T>
                  Git keeps the commits that are on a branch. Everything else in this worktree is
                  deleted.
                </T>
              ) : (
                <T>No thread uses this folder, but it may hold the only copy of its files.</T>
              )}
            </p>
            <div className="space-y-1.5 rounded-lg bg-muted/72 px-3 py-2.5">
              <Badge variant={kind.badge}>{m(kind.label)}</Badge>
              <code className="block text-xs leading-normal text-foreground">{item.path}</code>
            </div>
            <ul className="list-disc space-y-1 ps-4 text-foreground">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogClose render={<Button variant="outline" />}>
          <T>Cancel</T>
        </AlertDialogClose>
        <Button variant="destructive" onClick={onConfirm}>
          <T>Remove anyway</T>
        </Button>
      </AlertDialogFooter>
    </>
  );
}
