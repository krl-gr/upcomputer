import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { T3CodeImportJob, T3CodeImportResult } from "@t3tools/contracts/t3CodeImport";
import { useNavigate } from "@tanstack/react-router";
import { part, plural, T, useGT, Var } from "gt-react";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { RelativeTime } from "../components/RelativeTime";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogAction,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { toastManager } from "../components/ui/toast";
import { formatBytes } from "../lib/formatBytes";
import { isLocalEnvironmentDisabled } from "../localEnvironment";
import { useRemoteOpenState } from "../remoteOpen";
import { useDesktopUpdateState } from "../state/desktopUpdate";
import { usePrimaryEnvironmentId } from "../state/environments";
import {
  defaultSelection,
  isUpToDate,
  jobFraction,
  selectionIsEmpty,
  type T3CodeData,
  type T3CodeScan,
} from "./t3CodeImport.logic";
import { T3CodeImportReview } from "./T3CodeImportReview";
import type { T3CodeImport } from "./useT3CodeImport";
import { useT3CodeImportText } from "./useT3CodeImportText";

/** The app's blue accent is for messages; here the filled button and checks follow the text color. */
const NEUTRAL_ACCENT = "[--primary:var(--foreground)] [--primary-foreground:var(--background)]";

/**
 * Every step of the import. Closing it never stops a running import: the sidebar card, Settings and
 * this dialog all show the same job.
 */
export function T3CodeImportDialog({
  environmentId,
  t3CodeImport,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly t3CodeImport: T3CodeImport;
  readonly onClose: () => void;
}) {
  const { scan, job } = t3CodeImport;
  const [choosingFolder, setChoosingFolder] = useState(false);
  const close = () => {
    onClose();
    if (job !== null && job.kind !== "running") t3CodeImport.clearJob();
  };
  const tryAgain = () => {
    t3CodeImport.clearJob();
    t3CodeImport.readAgain();
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : close())}>
      <DialogPopup
        className="max-w-lg"
        data-t3-code-import-dialog={job?.kind ?? scan?.kind ?? "reading"}
      >
        <div className={`flex min-h-0 flex-col ${NEUTRAL_ACCENT}`}>
          {job?.kind === "running" ? (
            <RunningStep job={job} onStop={t3CodeImport.stop} />
          ) : job?.kind === "stopped" ? (
            <StoppedStep job={job} onContinue={tryAgain} />
          ) : job?.kind === "done" ? (
            <DoneStep
              result={job.result}
              onRetry={tryAgain}
              onOpenLatestThread={
                t3CodeImport.openLatestThread === null
                  ? null
                  : () => {
                      onClose();
                      t3CodeImport.openLatestThread?.();
                    }
              }
            />
          ) : job?.kind === "failed" ? (
            <FailedStep job={job} onRetry={tryAgain} />
          ) : scan === null ? (
            <ReadingStep />
          ) : choosingFolder || scan.kind === "notFound" ? (
            <FolderStep
              environmentId={environmentId}
              scan={scan}
              onUse={(folder) => {
                t3CodeImport.readFolder(folder);
                setChoosingFolder(false);
              }}
              onBack={scan.kind === "notFound" ? null : () => setChoosingFolder(false)}
            />
          ) : scan.kind === "diskFull" ? (
            <FailedStep
              job={{ reason: "diskFull", neededBytes: scan.neededBytes }}
              onRetry={t3CodeImport.readAgain}
            />
          ) : scan.kind === "blocked" ? (
            <BlockedStep
              environmentId={environmentId}
              scan={scan}
              onChangeFolder={() => setChoosingFolder(true)}
              onRetry={t3CodeImport.readAgain}
              onClose={onClose}
            />
          ) : isUpToDate(scan.data) ? (
            <UpToDateStep data={scan.data} onChangeFolder={() => setChoosingFolder(true)} />
          ) : (
            <ReviewStep
              key={scan.data.folder}
              data={scan.data}
              onImport={t3CodeImport.start}
              onChangeFolder={() => setChoosingFolder(true)}
            />
          )}
        </div>
      </DialogPopup>
    </Dialog>
  );
}

function ReadingStep() {
  const text = useT3CodeImportText();
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Import from T3 Code</T>
        </DialogTitle>
        <DialogDescription role="status">{text.reading}</DialogDescription>
      </DialogHeader>
      <DialogFooter variant="bare">
        <DialogClose render={<Button variant="outline" />}>
          <T>Cancel</T>
        </DialogClose>
      </DialogFooter>
    </>
  );
}

function ReviewStep({
  data,
  onImport,
  onChangeFolder,
}: {
  readonly data: T3CodeData;
  readonly onImport: T3CodeImport["start"];
  readonly onChangeFolder: () => void;
}) {
  const gt = useGT();
  const [selection, setSelection] = useState(() => defaultSelection(data));
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Import from T3 Code</T>
        </DialogTitle>
        <DialogDescription>
          <T>Up.computer copies what you pick. T3 Code keeps working, and nothing in it changes.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <T3CodeImportReview
          data={data}
          selection={selection}
          onSelectionChange={setSelection}
          onChangeFolder={onChangeFolder}
        />
      </DialogPanel>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          <T>Cancel</T>
        </DialogClose>
        <DialogAction
          disabled={selectionIsEmpty(selection)}
          onClick={() => onImport(data, selection)}
          data-t3-code-import="start"
          data-track="t3_code_import.start"
        >
          {gt({ context: "verb" })`Import`}
        </DialogAction>
      </DialogFooter>
    </>
  );
}

/** Drawn in the text color, so it fits the dark sidebar card too. */
export function T3CodeImportBar({
  job,
}: {
  readonly job: Extract<T3CodeImportJob, { kind: "running" }>;
}) {
  const gt = useGT();
  const percent = Math.round(jobFraction(job) * 100);
  return (
    <div
      role="progressbar"
      aria-label={gt`Importing from T3 Code`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-1.5 w-full overflow-hidden rounded-full bg-current/12"
    >
      <div
        className="h-full rounded-full bg-current transition-[width] duration-300 ease-out"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function RunningStep({
  job,
  onStop,
}: {
  readonly job: Extract<T3CodeImportJob, { kind: "running" }>;
  readonly onStop: () => void;
}) {
  const text = useT3CodeImportText();
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Importing from T3 Code</T>
        </DialogTitle>
        <DialogDescription>
          <T>Close this window any time. The import keeps going.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="space-y-3 pt-2 pb-1">
          <T3CodeImportBar job={job} />
          <p className="text-sm text-muted-foreground tabular-nums">{text.progress(job)}</p>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button variant="outline" onClick={onStop} data-t3-code-import="stop">
          <T context="verb, stops an import">Stop</T>
        </Button>
        <DialogClose render={<DialogAction />}>
          <T context="verb, closes the window while the import goes on">Hide</T>
        </DialogClose>
      </DialogFooter>
    </>
  );
}

function StoppedStep({
  job,
  onContinue,
}: {
  readonly job: Extract<T3CodeImportJob, { kind: "stopped" }>;
  readonly onContinue: () => void;
}) {
  const text = useT3CodeImportText();
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Import stopped</T>
        </DialogTitle>
        <DialogDescription>
          <T>
            <Var>{text.threads(job.done)}</Var> already arrived. Continue any time to bring the
            rest.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogFooter variant="bare">
        <Button variant="outline" onClick={onContinue}>
          <T>Continue import</T>
        </Button>
        <DialogClose render={<DialogAction />}>
          <T>Done</T>
        </DialogClose>
      </DialogFooter>
    </>
  );
}

function DoneStep({
  result,
  onRetry,
  onOpenLatestThread,
}: {
  readonly result: T3CodeImportResult;
  readonly onRetry: () => void;
  /** Null when every imported thread is in the archive. */
  readonly onOpenLatestThread: (() => void) | null;
}) {
  const gt = useGT();
  const text = useT3CodeImportText();
  const hasThreads = result.threads > 0;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {result.failedThreads > 0 ? gt`Almost everything is here` : gt`Your T3 Code work is here`}
        </DialogTitle>
        <DialogDescription>
          <T>T3 Code is unchanged. You can keep using it, or import again later for new threads.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <ul className="space-y-2.5 pt-1">
          {result.projects > 0 ? (
            <ResultLine
              note={
                result.joined > 0
                  ? gt`${plural({ count: result.joined }, { one: part`${{ count: result.joined }} was already here`, other: part`${{ count: result.joined }} were already here` })}`
                  : undefined
              }
            >
              {text.projects(result.projects)}
            </ResultLine>
          ) : null}
          {hasThreads ? (
            <ResultLine
              note={
                result.archived > 0 ? gt`${{ count: result.archived }} in the archive` : undefined
              }
            >
              {text.threads(result.threads)}
            </ResultLine>
          ) : null}
          {result.settings > 0 ? (
            <ResultLine
              note={
                result.settingsKept > 0
                  ? gt`${{ count: result.settingsKept }} kept as you set them here`
                  : undefined
              }
            >
              {gt`${plural({ count: result.settings }, { one: part`${{ count: result.settings }} setting`, other: part`${{ count: result.settings }} settings` })}`}
            </ResultLine>
          ) : null}
          {result.shortcuts > 0 ? (
            <ResultLine>{gt`${plural({ count: result.shortcuts }, { one: part`${{ count: result.shortcuts }} keyboard shortcut`, other: part`${{ count: result.shortcuts }} keyboard shortcuts` })}`}</ResultLine>
          ) : null}
          {result.failedThreads > 0 ? (
            <li className="flex items-start gap-2.5 text-sm">
              <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
              <span className="min-w-0 text-pretty">
                <T>
                  <Var>{text.threads(result.failedThreads)}</Var> could not be read. Nothing was
                  lost in T3 Code.
                </T>
              </span>
            </li>
          ) : null}
        </ul>
        {result.worktrees > 0 ? (
          <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
            <T>
              Keep the ~/.t3/worktrees folder: <Var>{text.threads(result.worktrees)}</Var> will go
              on working there.
            </T>
          </p>
        ) : null}
      </DialogPanel>
      <DialogFooter>
        {result.failedThreads > 0 ? (
          <Button variant="outline" onClick={onRetry}>
            <T>Try again</T>
          </Button>
        ) : onOpenLatestThread !== null ? (
          <Button variant="outline" onClick={onOpenLatestThread}>
            <T>Open latest thread</T>
          </Button>
        ) : null}
        <DialogClose render={<DialogAction />}>
          <T>Done</T>
        </DialogClose>
      </DialogFooter>
    </>
  );
}

function ResultLine({
  children,
  note,
}: {
  readonly children: ReactNode;
  readonly note?: string | undefined;
}) {
  return (
    <li className="flex items-center gap-2.5 text-sm">
      <CheckIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0">
        <span className="text-foreground">{children}</span>
        {note === undefined ? null : <span className="text-muted-foreground">{` · ${note}`}</span>}
      </span>
    </li>
  );
}

function FailedStep({
  job,
  onRetry,
}: {
  readonly job: Omit<Extract<T3CodeImportJob, { kind: "failed" }>, "kind">;
  readonly onRetry: () => void;
}) {
  const gt = useGT();
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {job.reason === "diskFull"
            ? gt`Not enough space to import`
            : gt`The import did not finish`}
        </DialogTitle>
        <DialogDescription>
          {job.reason === "diskFull"
            ? gt`Up.computer needs about ${{ size: formatBytes(job.neededBytes ?? 0) }} free to copy your threads. Nothing was changed. Free some space, then try again.`
            : gt`Something interrupted it. What already arrived is safe, and nothing in T3 Code changed. Trying again adds only what is missing.`}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter variant="bare">
        <DialogClose render={<Button variant="outline" />}>
          <T>Close</T>
        </DialogClose>
        <DialogAction onClick={onRetry}>
          <T>Try again</T>
        </DialogAction>
      </DialogFooter>
    </>
  );
}

function BlockedStep({
  environmentId,
  scan,
  onChangeFolder,
  onRetry,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly scan: Extract<T3CodeScan, { kind: "blocked" }>;
  readonly onChangeFolder: () => void;
  readonly onRetry: () => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const updates = useDesktopUpdateState();
  const isThisComputer = useRemoteOpenState(environmentId).mode === "local-exec";
  const newer = scan.reason === "newer";
  const canUpdate = isThisComputer && updates !== null && updates.status !== "disabled";
  const checkForUpdates = () => {
    onClose();
    // About shows what the check finds, with its Download and Restart.
    void window.desktopBridge?.checkForUpdate().catch(() => undefined);
    void navigate({ to: "/settings/about" });
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {newer ? gt`Update Up.computer first` : gt`T3 Code's data could not be read`}
        </DialogTitle>
        <DialogDescription>
          {newer
            ? gt`Your T3 Code is newer than this version of Up.computer can read. After an update you can import everything. Nothing was changed.`
            : gt`The data in ${{ folder: scan.folder }} is damaged or incomplete. Open T3 Code once to check that it works, then try again. Nothing was changed.`}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter variant="bare">
        <Button variant="outline" onClick={onChangeFolder}>
          <T>Change folder</T>
        </Button>
        {!newer ? (
          <DialogAction onClick={onRetry}>
            <T>Try again</T>
          </DialogAction>
        ) : canUpdate ? (
          <DialogAction onClick={checkForUpdates}>
            <T>Check for updates</T>
          </DialogAction>
        ) : (
          <DialogClose render={<DialogAction />}>
            <T>Close</T>
          </DialogClose>
        )}
      </DialogFooter>
    </>
  );
}

function UpToDateStep({
  data,
  onChangeFolder,
}: {
  readonly data: T3CodeData;
  readonly onChangeFolder: () => void;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Nothing new in T3 Code</T>
        </DialogTitle>
        <DialogDescription>
          <T>
            You imported everything <Var>{<RelativeTime timestamp={data.importedAt ?? ""} />}</Var>.
            New threads you start in T3 Code will show up here to import.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogFooter variant="bare">
        <Button variant="outline" onClick={onChangeFolder}>
          <T>Change folder</T>
        </Button>
        <DialogClose render={<DialogAction />}>
          <T>Done</T>
        </DialogClose>
      </DialogFooter>
    </>
  );
}

/** The system's folder picker, which names folders on this computer only; null elsewhere. */
function useFolderPicker(environmentId: EnvironmentId) {
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const [localEnvironmentDisabled] = useState(isLocalEnvironmentDisabled);
  const isThisComputer = useRemoteOpenState(environmentId).mode === "local-exec";
  const pickFolder = window.desktopBridge?.pickFolder;
  return pickFolder !== undefined &&
    isThisComputer &&
    environmentId === primaryEnvironmentId &&
    !localEnvironmentDisabled
    ? pickFolder
    : null;
}

function FolderStep({
  environmentId,
  scan,
  onUse,
  onBack,
}: {
  readonly environmentId: EnvironmentId;
  readonly scan: T3CodeScan;
  readonly onUse: (folder: string) => void;
  /** Null when there is no import to go back to. */
  readonly onBack: (() => void) | null;
}) {
  const gt = useGT();
  const pickFolder = useFolderPicker(environmentId);
  const notFound = scan.kind === "notFound";
  const [folder, setFolder] = useState(notFound && scan.picked ? scan.folder : "");
  const failed = notFound && scan.picked && folder === scan.folder;
  const browse = () =>
    void pickFolder?.().then(
      (picked) => {
        if (picked !== null) setFolder(picked);
      },
      () => {
        toastManager.add({ type: "error", title: gt`Couldn't open the folder picker` });
      },
    );
  return (
    <form
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        if (folder.trim() !== "") onUse(folder.trim());
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {notFound && !scan.picked ? gt`T3 Code was not found` : gt`Where is T3 Code's data?`}
        </DialogTitle>
        <DialogDescription>
          {notFound && !scan.picked
            ? gt`Up.computer looked in ${{ folder: scan.folder }}. If you keep T3 Code's data somewhere else, enter that folder.`
            : gt`Usually it is ~/.t3. Enter the folder if you moved it.`}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Input
              value={folder}
              onChange={(event) => setFolder(event.target.value)}
              aria-label={gt`T3 Code data folder`}
              aria-invalid={failed}
              placeholder="~/.t3"
              spellCheck={false}
            />
            {pickFolder === null ? null : (
              <Button variant="outline" onClick={browse} data-t3-code-import="pick-folder">
                <T>Browse</T>
              </Button>
            )}
          </div>
          {failed ? (
            <p role="alert" className="text-sm text-destructive">
              <T>There is no T3 Code data in this folder.</T>
            </p>
          ) : null}
        </div>
      </DialogPanel>
      <DialogFooter>
        {onBack === null ? (
          <DialogClose render={<Button variant="outline" />}>
            <T>Cancel</T>
          </DialogClose>
        ) : (
          <Button variant="outline" onClick={onBack}>
            <T context="verb, returns to the previous step">Back</T>
          </Button>
        )}
        <Button type="submit" disabled={folder.trim() === "" || failed}>
          <T>Use this folder</T>
        </Button>
      </DialogFooter>
    </form>
  );
}
