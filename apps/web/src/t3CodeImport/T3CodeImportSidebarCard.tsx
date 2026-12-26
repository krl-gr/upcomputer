import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { XIcon } from "lucide-react";

import { toastManager } from "../components/ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import { cn } from "../lib/utils";
import { useRemoteOpenState } from "../remoteOpen";
import {
  SIDEBAR_ACTION_BUTTON,
  SIDEBAR_CARD,
  SIDEBAR_CARD_BUTTON,
  SIDEBAR_CARD_BUTTON_ON,
  SIDEBAR_CARD_TITLE,
  SIDEBAR_ROW_HEIGHT,
} from "../sidebarMetrics/sidebarMetrics";
import { usePrimaryEnvironmentId } from "../state/environments";
import { jobFraction } from "./t3CodeImport.logic";
import { T3CodeImportBar, T3CodeImportDialog } from "./T3CodeImportDialog";
import { useT3CodeImport } from "./useT3CodeImport";

/**
 * Above the sidebar's footer buttons: the offer to import from T3 Code, then the running import once
 * its window is closed, then how it ended. The compact sidebar hides it with every other footer
 * notice; Settings, Projects always has the import.
 */
export function T3CodeImportSidebarCard() {
  const environmentId = usePrimaryEnvironmentId();
  const isThisComputer = useRemoteOpenState(environmentId).mode === "local-exec";
  return environmentId === null || !isThisComputer ? null : (
    <Card key={environmentId} environmentId={environmentId} />
  );
}

function Card({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const t3CodeImport = useT3CodeImport(environmentId, open);
  const card = useRef<HTMLElement>(null);
  const jobKind = t3CodeImport?.job?.kind;

  const reportHidden = useEffectEvent((ended: "done" | "failed") => {
    const shown = card.current?.checkVisibility() && card.current.closest("[inert]") === null;
    if (open || shown) return;
    const openLatestThread = t3CodeImport?.openLatestThread ?? null;
    toastManager.add(
      ended === "failed"
        ? { type: "error", title: gt`Import did not finish` }
        : {
            type: "success",
            title: gt`Imported from T3 Code`,
            ...(openLatestThread === null
              ? {}
              : {
                  actionProps: {
                    children: gt`Open latest thread`,
                    onClick: openLatestThread,
                  },
                }),
          },
    );
  });
  const lastJobKind = useRef(jobKind);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the import ends on the server, and a hidden sidebar cannot show it
  useEffect(() => {
    const wasRunning = lastJobKind.current === "running";
    lastJobKind.current = jobKind;
    if (wasRunning && (jobKind === "done" || jobKind === "failed")) reportHidden(jobKind);
  }, [jobKind]);

  if (t3CodeImport === null) return null;
  const { job, offerOpen } = t3CodeImport;

  const openWindow = () => setOpen(true);
  const dismiss = () => {
    // To Settings, where the import still is. Lost focus would go to Search.
    card.current
      ?.closest('[data-sidebar="footer"]')
      ?.querySelector<HTMLElement>('[data-track="sidebar.settings"]')
      ?.focus();
    if (job !== null) t3CodeImport.clearJob();
    if (offerOpen) t3CodeImport.dismissOffer();
  };

  let content: ReactNode = null;
  if (job?.kind === "running") {
    content = (
      <button
        type="button"
        onClick={openWindow}
        data-t3-code-import="show"
        className="grid w-full cursor-pointer rounded-xl p-0.75 text-start outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className={cn("flex items-center gap-2 px-1", SIDEBAR_ROW_HEIGHT)}>
          <span className={SIDEBAR_CARD_TITLE}>{gt`Importing from T3 Code`}</span>
          <span className="text-xs text-sidebar-muted-foreground tabular-nums @max-[13rem]:hidden">
            {gt`${{ percent: Math.round(jobFraction(job) * 100) }}%`}
          </span>
        </span>
        <span className="px-1 pt-1 pb-2 text-foreground">
          <T3CodeImportBar job={job} />
        </span>
      </button>
    );
  } else if (job?.kind === "done" || job?.kind === "failed" || offerOpen) {
    const ended = job?.kind === "done" || job?.kind === "failed";
    content = (
      <div className="grid p-0.75">
        <div className={cn("flex items-center gap-1 px-1", SIDEBAR_ROW_HEIGHT)}>
          <span className={SIDEBAR_CARD_TITLE}>
            {job?.kind === "done"
              ? gt`Imported from T3 Code`
              : job?.kind === "failed"
                ? gt`Import did not finish`
                : gt`Import from T3 Code`}
          </span>
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={
                    ended ? gt({ context: "verb, hides a notice" })`Dismiss` : gt`Not now`
                  }
                  data-track={ended ? "t3_code_import.dismiss" : "t3_code_import.not_now"}
                  className={SIDEBAR_ACTION_BUTTON}
                  onClick={dismiss}
                />
              }
            >
              <XIcon />
            </TooltipTrigger>
            <TooltipPopup side="right" sideOffset={16}>
              {ended
                ? gt({ context: "verb, hides a notice" })`Dismiss`
                : gt`Later in Settings, Projects`}
            </TooltipPopup>
          </Tooltip>
        </div>
        <div className="grid p-1">
          <button
            type="button"
            onClick={openWindow}
            data-t3-code-import={ended ? "show" : "review"}
            data-track={ended ? "t3_code_import.show" : "t3_code_import.review"}
            className={cn(SIDEBAR_CARD_BUTTON, SIDEBAR_CARD_BUTTON_ON)}
          >
            {ended
              ? gt({ context: "verb, opens what was imported or what went wrong" })`Show`
              : gt({ context: "verb, opens the import window" })`Start`}
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {content === null ? null : (
        <section
          ref={card}
          aria-label={gt`Import from T3 Code`}
          data-t3-code-import-card={job?.kind ?? "offer"}
          className={cn(
            SIDEBAR_CARD,
            "shrink-0 transition-[opacity,translate] duration-180 ease-drawer starting:translate-y-1.5 starting:opacity-0 motion-reduce:transition-none",
          )}
        >
          {content}
        </section>
      )}
      {open ? (
        <T3CodeImportDialog
          environmentId={environmentId}
          t3CodeImport={t3CodeImport}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
