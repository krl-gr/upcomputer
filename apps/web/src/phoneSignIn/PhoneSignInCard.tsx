import { useMessages } from "gt-react";
import { CheckIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import type { PhoneSignInMethod, PhoneSignInPlace, PhoneSignInView } from "./phoneSignIn.logic";
import { PHONE_SIGN_IN_COPY } from "./phoneSignInCopy";
import { PhoneAppCode, PhoneSignInMethods } from "./PhoneSignInParts";

/**
 * The phone offer as a small card at the foot of the sidebar, shown once the
 * person's first agent has answered: setup is behind them, and the card waits
 * beside the chat until they sign in or put it away. Presentational: the caller
 * owns the sign-in and remembers the dismissal.
 */
export function PhoneSignInCard({
  view,
  place,
  defaultChoosing = false,
  onSignIn,
  onCancel,
  onDismiss,
}: {
  readonly view: PhoneSignInView;
  readonly place: PhoneSignInPlace;
  /** Starts with the methods showing, for state sheets. */
  readonly defaultChoosing?: boolean;
  readonly onSignIn: (method: PhoneSignInMethod) => void;
  /** Gives up on the sign-in the browser holds. */
  readonly onCancel: () => void;
  /** Puts the card away for good, signed in or not. */
  readonly onDismiss: () => void;
}) {
  const m = useMessages();
  const copy = PHONE_SIGN_IN_COPY;
  const [choosing, setChoosing] = useState(defaultChoosing);
  const done = view.kind === "done";
  return (
    <aside
      className="relative rounded-xl border border-sidebar-border bg-background p-3 text-foreground shadow-xs"
      aria-label={m(copy.title)}
      data-phone-sign-in-card={view.kind}
    >
      <Button
        className="absolute top-1.5 right-1.5"
        variant="ghost-muted"
        size="icon-xs"
        aria-label={m(done ? copy.done : copy.notNow)}
        onClick={onDismiss}
        data-phone-sign-in-action="dismiss"
      >
        <XIcon />
      </Button>
      <p className="flex items-center gap-1.5 pr-6 text-sm leading-snug font-medium">
        {done ? (
          <CheckIcon className="size-4 shrink-0 text-success-foreground" aria-hidden />
        ) : null}
        {done ? m(copy.ready) : m(copy.titleShort)}
      </p>
      {done ? (
        <>
          <div className="mt-2.5 flex items-center gap-3">
            <PhoneAppCode size={72} />
            <p className="min-w-0 text-xs leading-relaxed text-muted-foreground">
              {m(copy.scanShort)}
            </p>
          </div>
          <Button className="mt-3 w-full" variant="outline" size="sm" onClick={onDismiss}>
            {m(copy.done)}
          </Button>
        </>
      ) : view.kind === "waiting" ? (
        <>
          <p
            className="mt-1.5 flex items-center gap-2 text-xs leading-relaxed text-muted-foreground"
            role="status"
          >
            <Spinner size="sm" className="shrink-0" />
            {m(copy.waiting)}
          </p>
          <Button className="mt-3 w-full" variant="outline" size="sm" onClick={onCancel}>
            {m(copy.cancel)}
          </Button>
        </>
      ) : (
        <>
          {view.kind === "failed" ? (
            <p className="mt-1 text-xs leading-relaxed text-destructive" role="alert">
              {m(copy.failedShort)}
            </p>
          ) : (
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {m(copy.line[place])}
            </p>
          )}
          {choosing || view.kind === "failed" ? (
            <PhoneSignInMethods
              view={view}
              size="sm"
              labels="short"
              className="mt-3 grid-cols-2 gap-1.5"
              onSignIn={onSignIn}
            />
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setChoosing(true)}
                data-phone-sign-in-action="sign-in"
              >
                {m(copy.signIn)}
              </Button>
              <Button variant="ghost-muted" size="sm" onClick={onDismiss}>
                {m(copy.notNow)}
              </Button>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
