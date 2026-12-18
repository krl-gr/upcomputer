import { useMessages } from "gt-react";
import { CheckIcon } from "lucide-react";

import { Button, InlineButton } from "../components/ui/button";
import { isElectron } from "../env";
import type { PhoneSignInMethod, PhoneSignInPlace, PhoneSignInView } from "./phoneSignIn.logic";
import { PHONE_SIGN_IN_COPY } from "./phoneSignInCopy";
import { PhoneAppCode, PhoneSignInArt, PhoneSignInMethods } from "./PhoneSignInParts";

/**
 * The optional phone step of first-run setup, before agent setup: what the
 * account is for, the sign-in methods, and a skip as easy to find as they are.
 * Once signed in it shows where to get the phone app. Presentational: the
 * caller owns the sign-in.
 */
export function PhoneSignInStep({
  view,
  place,
  onSignIn,
  onCancel,
  onSkip,
  onContinue,
}: {
  readonly view: PhoneSignInView;
  readonly place: PhoneSignInPlace;
  readonly onSignIn: (method: PhoneSignInMethod) => void;
  /** Gives up on the sign-in the browser holds. */
  readonly onCancel: () => void;
  readonly onSkip: () => void;
  readonly onContinue: () => void;
}) {
  const m = useMessages();
  const copy = PHONE_SIGN_IN_COPY;
  return (
    <main
      className="fixed inset-0 z-50 flex flex-col bg-background text-foreground [container-type:size]"
      data-phone-sign-in-step={view.kind}
    >
      {/* The desktop window only moves where CSS opts in, so keep a titlebar strip. */}
      {isElectron ? (
        <div className="drag-region h-(--workspace-topbar-height) shrink-0" aria-hidden />
      ) : null}
      <div className="flex min-h-0 flex-1 items-center-safe justify-center overflow-y-auto scrollbar-gutter-both px-4 py-8 [@container(max-height:34rem)]:py-2 [@container(min-width:40rem)]:px-6">
        <section className="w-full max-w-md text-center" aria-labelledby="phone-sign-in-title">
          {/* A short window drops the picture so skip stays in view. */}
          <PhoneSignInArt className="mb-7 [@container(max-height:42rem)]:hidden" />
          {view.kind === "done" ? (
            <>
              <h1
                id="phone-sign-in-title"
                className="flex items-center justify-center gap-2 text-2xl font-semibold tracking-tight [@container(max-height:34rem)]:text-xl"
              >
                <CheckIcon className="size-5 shrink-0 text-success-foreground" aria-hidden />
                {m(copy.step.doneTitle[place])}
              </h1>
              <div className="mt-6 flex items-center gap-5 rounded-xl border border-border p-4 text-left [@container(max-height:34rem)]:mt-3 [@container(max-height:34rem)]:p-3">
                <PhoneAppCode size={96} />
                <p className="min-w-0 text-base leading-relaxed text-muted-foreground [@container(max-height:34rem)]:text-sm">
                  {m(copy.scan)}
                </p>
              </div>
              <Button className="mt-5 w-full" size="lg" onClick={onContinue}>
                {m(copy.step.continue)}
              </Button>
            </>
          ) : (
            <>
              <h1
                id="phone-sign-in-title"
                className="text-2xl font-semibold tracking-tight text-balance [@container(max-height:34rem)]:text-xl"
              >
                {m(copy.step.headline)}{" "}
                <span className="text-muted-foreground">{m(copy.optional)}</span>
              </h1>
              {/* The smallest window drops the intro, so every button fits. */}
              <p className="mt-3 text-base leading-relaxed text-pretty text-muted-foreground [@container(max-height:34rem)]:hidden">
                {m(copy.step.intro[place])}
              </p>
              <PhoneSignInMethods
                view={view}
                size="lg"
                labels="fitted"
                className="mt-7 grid-cols-2 text-left [@container(max-height:34rem)]:mt-3 [@container(max-height:34rem)]:gap-1.5"
                onSignIn={onSignIn}
              />
              {/* One line under the buttons in every state, so skip never moves. */}
              <p
                className="mt-3 flex min-h-5 items-center justify-center gap-2 text-sm text-muted-foreground [@container(max-height:34rem)]:mt-1.5"
                role={view.kind === "failed" ? "alert" : "status"}
              >
                {view.kind === "waiting" ? (
                  <>
                    {m(copy.waiting)}
                    <InlineButton tone="muted" onClick={onCancel}>
                      {m(copy.cancel)}
                    </InlineButton>
                  </>
                ) : view.kind === "failed" ? (
                  <span className="text-destructive">{m(copy.failed)}</span>
                ) : (
                  <span className="[@container(max-height:26rem)]:hidden">
                    {m(copy.step.later)}
                  </span>
                )}
              </p>
              {/* As easy to hit as a sign-in button, in a tone no shared Button variant has. */}
              <button
                type="button"
                className="mt-3 inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-lg bg-foreground/7 text-sm font-medium text-foreground outline-none hover:bg-foreground/11 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:scale-[0.99] [@container(max-height:34rem)]:mt-1.5 [@container(max-height:34rem)]:h-9"
                onClick={onSkip}
                data-phone-sign-in-action="skip"
                data-track="onboarding.phone_sign_in.skip"
              >
                {m(copy.step.skip)}
              </button>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
