import { cva, type VariantProps } from "class-variance-authority";
import { useGT } from "gt-react";
import { type ComponentProps, type ReactNode, useRef, useState } from "react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import { cn } from "../lib/utils";
import { T3CodeImportBar, T3CodeImportDialog } from "./T3CodeImportDialog";
import { useT3CodeImport } from "./t3CodeImportPreview";
import { useT3CodeImportText } from "./useT3CodeImportText";

/**
 * Above the sidebar's footer buttons: the offer to import from T3 Code, then the running import once
 * its window is closed, then how it ended. The compact sidebar hides it with every other footer
 * notice; Settings, Projects always has the import.
 */
export function T3CodeImportSidebarCard() {
  const gt = useGT();
  const text = useT3CodeImportText();
  const t3CodeImport = useT3CodeImport();
  const [open, setOpen] = useState(false);
  const card = useRef<HTMLElement>(null);
  if (t3CodeImport === null) return null;
  const { scan, job, offerOpen } = t3CodeImport;

  const openWindow = () => setOpen(true);
  const dismiss = () => {
    // To Settings, where the import still is. Lost focus would go to Search.
    card.current
      ?.closest('[data-sidebar="footer"]')
      ?.querySelector<HTMLElement>('[data-track="sidebar.settings"]')
      ?.focus();
    t3CodeImport.clearJob();
    t3CodeImport.closeOffer();
  };

  let content: ReactNode = null;
  if (job?.kind === "running") {
    content = (
      <button
        type="button"
        onClick={openWindow}
        data-t3-code-import="show"
        className="grid w-full cursor-pointer gap-2.5 rounded-xl p-3 text-start outline-none hover:bg-white/6 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-3 focus-visible:outline-white"
      >
        <CardText title={gt`Importing from T3 Code`} detail={text.progress(job)} />
        <T3CodeImportBar job={job} />
      </button>
    );
  } else if (job?.kind === "done" || job?.kind === "failed") {
    content = (
      <div className="grid gap-3 p-3">
        <CardText
          title={
            job.kind === "done" ? gt`Your T3 Code work is here` : gt`The import did not finish`
          }
          detail={
            job.kind === "done"
              ? gt`${{ projects: text.projects(job.result.projects) }}, ${{ threads: text.threads(job.result.threads) }}`
              : gt`Nothing in T3 Code changed`
          }
        />
        <div className="grid grid-cols-2 gap-1.5">
          <CardButton onClick={dismiss}>
            {gt({ context: "verb, hides a notice" })`Dismiss`}
          </CardButton>
          <CardButton tone="primary" onClick={openWindow} data-t3-code-import="show">
            {gt({ context: "verb, opens what was imported or what went wrong" })`Show`}
          </CardButton>
        </div>
      </div>
    );
  } else if (offerOpen && scan.kind !== "notFound") {
    const found = scan.kind === "found";
    content = (
      <div className="grid gap-3 p-3">
        <CardText
          title={gt`Import from T3 Code`}
          detail={found ? text.summary(scan.data) : gt`Update Up.computer first`}
        />
        <div className="grid grid-cols-2 gap-1.5">
          <Tooltip>
            <TooltipTrigger
              render={<CardButton onClick={dismiss} data-track="t3_code_import.not_now" />}
            >
              {gt`Not now`}
            </TooltipTrigger>
            <TooltipPopup
              side="bottom"
              sideOffset={14}
            >{gt`Later in Settings, Projects`}</TooltipPopup>
          </Tooltip>
          <CardButton
            tone="primary"
            onClick={openWindow}
            data-t3-code-import="review"
            data-track="t3_code_import.review"
          >
            {found
              ? gt({ context: "verb, opens the import window" })`Start`
              : gt({ context: "verb, opens what was imported or what went wrong" })`Show`}
          </CardButton>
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
          data-t3-code-import-card={job?.kind ?? scan.kind}
          className={CARD}
        >
          {content}
        </section>
      )}
      {open ? (
        <T3CodeImportDialog t3CodeImport={t3CodeImport} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/**
 * Black in light mode. On the dark sidebar black would read as a hole, so there the card is a step
 * lighter than the sidebar, with a hairline and a lit top edge.
 */
const CARD = cn(
  "shrink-0 rounded-xl bg-black text-white shadow-md/20",
  "dark:bg-white/9 dark:shadow-lg/40 dark:ring-1 dark:ring-white/10 dark:ring-inset",
  "transition-[opacity,translate] duration-180 ease-drawer starting:translate-y-1.5 starting:opacity-0 motion-reduce:transition-none",
);

function CardText({ title, detail }: { readonly title: string; readonly detail: string }) {
  return (
    <span className="flex min-w-0 items-start gap-2.5 @max-[13rem]:gap-2">
      <T3CodeMark />
      <span className="min-w-0">
        <span className="block text-pretty text-sm leading-4.5 font-medium @max-[13rem]:text-xs @max-[13rem]:leading-4.5">
          {title}
        </span>
        <span className="mt-0.5 block text-pretty text-xs leading-4 text-white/60 tabular-nums @max-[13rem]:text-2xs @max-[13rem]:leading-4">
          {detail}
        </span>
      </span>
    </span>
  );
}

function T3CodeMark() {
  return (
    <svg
      viewBox="15.5309 37 94.3941 56.96"
      fill="currentColor"
      aria-hidden
      className="mt-0.75 h-3.25 w-auto shrink-0"
    >
      <path d="M33.4509 93V47.56H15.5309V37H64.3309V47.56H46.4109V93H33.4509ZM86.7253 93.96C82.832 93.96 78.9653 93.4533 75.1253 92.44C71.2853 91.3733 68.032 89.88 65.3653 87.96L70.4053 78.04C72.5386 79.5867 75.0186 80.8133 77.8453 81.72C80.672 82.6267 83.5253 83.08 86.4053 83.08C89.6586 83.08 92.2186 82.44 94.0853 81.16C95.952 79.88 96.8853 78.12 96.8853 75.88C96.8853 73.7467 96.0586 72.0667 94.4053 70.84C92.752 69.6133 90.0853 69 86.4053 69H80.4853V60.44L96.0853 42.76L97.5253 47.4H68.1653V37H107.365V45.4L91.8453 63.08L85.2853 59.32H89.0453C95.9253 59.32 101.125 60.8667 104.645 63.96C108.165 67.0533 109.925 71.0267 109.925 75.88C109.925 79.0267 109.099 81.9867 107.445 84.76C105.792 87.48 103.259 89.6933 99.8453 91.4C96.432 93.1067 92.0586 93.96 86.7253 93.96Z" />
    </svg>
  );
}

const cardButtonVariants = cva(
  "relative inline-flex h-8 cursor-pointer items-center justify-center rounded-lg px-2 text-base font-medium whitespace-nowrap outline-none transition-[background-color,scale] active:scale-[0.97] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 focus-visible:outline-2 focus-visible:outline-solid sm:h-7 sm:text-sm",
  {
    variants: {
      tone: {
        quiet:
          "bg-white/10 text-white/85 hover:bg-white/16 hover:text-white focus-visible:-outline-offset-2 focus-visible:outline-white",
        primary:
          "bg-white text-black hover:bg-white/88 focus-visible:-outline-offset-4 focus-visible:outline-black",
      },
    },
    defaultVariants: { tone: "quiet" },
  },
);

/** Button's variants follow the theme; the card is dark in both. */
function CardButton({
  tone,
  ...props
}: Omit<ComponentProps<"button">, "className"> & VariantProps<typeof cardButtonVariants>) {
  return <button type="button" className={cardButtonVariants({ tone })} {...props} />;
}
