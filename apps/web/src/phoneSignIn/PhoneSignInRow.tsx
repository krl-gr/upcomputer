import { useMessages } from "gt-react";
import { ChevronDownIcon, SmartphoneIcon } from "lucide-react";
import { useState } from "react";

import { ReadyMark, RowIcon } from "../components/onboarding/WelcomeAgentSetup";
import { Button, InlineButton } from "../components/ui/button";
import { cn } from "../lib/utils";
import type { PhoneSignInMethod, PhoneSignInPlace, PhoneSignInView } from "./phoneSignIn.logic";
import { PHONE_SIGN_IN_COPY } from "./phoneSignInCopy";
import { PhoneAppCode, PhoneSignInMethods } from "./PhoneSignInParts";

/**
 * The phone offer as one band of the agent setup page, under Agents: a row in
 * the page's own shape that opens the sign-in methods below it, and "Ready" in
 * the agents' status column once signed in. Nothing to skip: it stands aside.
 * Presentational: the caller owns the sign-in.
 */
export function PhoneSignInRow({
  view,
  place,
  defaultOpen = false,
  onSignIn,
  onCancel,
}: {
  readonly view: PhoneSignInView;
  readonly place: PhoneSignInPlace;
  /** Starts with the panel open, for state sheets. */
  readonly defaultOpen?: boolean;
  readonly onSignIn: (method: PhoneSignInMethod) => void;
  /** Gives up on the sign-in the browser holds. */
  readonly onCancel: () => void;
}) {
  const m = useMessages();
  const copy = PHONE_SIGN_IN_COPY;
  const [toggled, setToggled] = useState(defaultOpen);
  // A sign-in under way or failed keeps its panel in view.
  const open = toggled || view.kind === "waiting" || view.kind === "failed";
  const done = view.kind === "done";
  return (
    // The band's grid is the Welcome page's own (`WelcomeSection`).
    <section
      className="grid gap-x-10 border-b border-border/60 py-4 sm:grid-cols-[6rem_minmax(0,1fr)]"
      data-phone-sign-in-row={view.kind}
    >
      <h2 className="text-sm leading-10 text-muted-foreground">{m(copy.band)}</h2>
      <div className="min-w-0">
        <div className="flex min-h-10 items-center gap-3 py-1">
          <RowIcon>
            <SmartphoneIcon className="size-[18px]" />
          </RowIcon>
          <div className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-foreground">{m(copy.title)}</span>
            <div className="text-xs leading-relaxed text-muted-foreground">
              {done ? m(copy.signedIn) : `${m(copy.optional)} ${m(copy.line[place])}`}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {done ? <ReadyMark /> : null}
            <Button
              size="sm"
              variant={done ? "ghost-muted" : "outline"}
              aria-expanded={open}
              onClick={() => setToggled(!open)}
              data-phone-sign-in-action={done ? "get-app" : "sign-in"}
            >
              {done ? m(copy.getApp) : m(copy.signIn)}
              <ChevronDownIcon className={cn("size-3.5", open && "rotate-180")} />
            </Button>
          </div>
        </div>
        {open ? (
          done ? (
            <div className="flex items-center gap-5 pt-2 pb-2 pl-8">
              <PhoneAppCode size={96} />
              <p className="max-w-64 min-w-0 text-sm leading-relaxed text-muted-foreground">
                {m(copy.scan)}
              </p>
            </div>
          ) : (
            <div className="pt-2 pb-2 pl-8">
              <PhoneSignInMethods
                view={view}
                size="default"
                labels="long"
                className="max-w-lg min-[30rem]:grid-cols-2"
                onSignIn={onSignIn}
              />
              {view.kind === "waiting" ? (
                <p
                  className="flex items-center gap-2 pt-2.5 text-xs text-muted-foreground"
                  role="status"
                >
                  {m(copy.waiting)}
                  <InlineButton tone="muted" onClick={onCancel}>
                    {m(copy.cancel)}
                  </InlineButton>
                </p>
              ) : view.kind === "failed" ? (
                <p className="pt-2.5 text-xs text-destructive" role="alert">
                  {m(copy.failedRow)}
                </p>
              ) : null}
            </div>
          )
        ) : null}
      </div>
    </section>
  );
}
