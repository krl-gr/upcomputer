import { useMessages } from "gt-react";
import { CheckIcon, FingerprintPatternIcon, MailIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ClaudeAI, GitHubIcon, GoogleIcon, OpenAI } from "../components/Icons";
import { Button, type ButtonSize } from "../components/ui/button";
import { QRCodeSvg } from "../components/ui/qr-code";
import { Spinner } from "../components/ui/spinner";
import { cn } from "../lib/utils";
import {
  LIKELY_PHONE_SIGN_IN_METHODS,
  PHONE_APP_URL,
  type PhoneSignInMethod,
  type PhoneSignInView,
} from "./phoneSignIn.logic";
import { PHONE_SIGN_IN_COPY } from "./phoneSignInCopy";

const METHOD_ICONS = {
  github: GitHubIcon,
  google: GoogleIcon,
  email: MailIcon,
  passkey: FingerprintPatternIcon,
} satisfies Record<PhoneSignInMethod, unknown>;

/**
 * One button per sign-in method. While the service loads they show disabled, and
 * while the browser holds a sign-in only its own button spins.
 */
export function PhoneSignInMethods({
  view,
  size,
  labels,
  className,
  onSignIn,
}: {
  readonly view: Exclude<PhoneSignInView, { readonly kind: "done" }>;
  readonly size: ButtonSize;
  /** `fitted` shows the long label where its size container is wide enough for it. */
  readonly labels: "long" | "short" | "fitted";
  readonly className?: string;
  readonly onSignIn: (method: PhoneSignInMethod) => void;
}) {
  const m = useMessages();
  const waitingFor = view.kind === "waiting" ? view.method : null;
  const disabled = view.methods === undefined || waitingFor !== null;
  return (
    <div className={cn("grid gap-2", className)} aria-busy={disabled}>
      {(view.methods ?? LIKELY_PHONE_SIGN_IN_METHODS).map((method) => {
        const Icon = METHOD_ICONS[method];
        return (
          <Button
            key={method}
            variant="outline"
            size={size}
            disabled={disabled}
            onClick={() => onSignIn(method)}
            data-phone-sign-in-method={method}
            data-track={`onboarding.phone_sign_in.${method}`}
          >
            {waitingFor === method ? <Spinner /> : <Icon aria-hidden />}
            <span className="min-w-0 flex-1 truncate text-start">
              {labels === "fitted" ? (
                <>
                  <span className="[@container(max-width:30rem)]:hidden">
                    {m(PHONE_SIGN_IN_COPY.methods[method].long)}
                  </span>
                  <span className="hidden [@container(max-width:30rem)]:inline" aria-hidden>
                    {m(PHONE_SIGN_IN_COPY.methods[method].short)}
                  </span>
                </>
              ) : (
                m(PHONE_SIGN_IN_COPY.methods[method][labels])
              )}
            </span>
          </Button>
        );
      })}
    </div>
  );
}

/** The phone app's code on a white tile, so it scans in both themes. */
export function PhoneAppCode({ size }: { readonly size: number }) {
  const m = useMessages();
  return (
    <div className="shrink-0 rounded-lg bg-white p-1.5 shadow-xs ring-1 ring-black/6">
      <QRCodeSvg
        value={PHONE_APP_URL}
        size={size}
        level="M"
        marginSize={1}
        title={m(PHONE_SIGN_IN_COPY.qrTitle)}
      />
    </div>
  );
}

const TILE =
  "border border-black/8 bg-white shadow-lg shadow-black/8 dark:border-white/10 dark:bg-secondary dark:shadow-black/40";

function ArtRow({ icon, done = false }: { readonly icon: ReactNode; readonly done?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="flex size-3 shrink-0 items-center justify-center">{icon}</span>
      <span className="h-1 flex-1 rounded-full bg-foreground/12" />
      {done ? <CheckIcon className="size-2.5 shrink-0 text-success-foreground" /> : null}
    </span>
  );
}

/*
 * A computer window and a phone showing the same two agents, as loose tiles in
 * the manner of the no-agent screen's stack. Static: nothing here repaints.
 */
export function PhoneSignInArt({ className }: { readonly className?: string }) {
  const rows = (
    <>
      <ArtRow icon={<ClaudeAI className="size-3" />} done />
      <ArtRow icon={<OpenAI className="size-3 text-black dark:text-white" />} />
    </>
  );
  return (
    <div className={cn("flex h-[5.5rem] items-center justify-center", className)} aria-hidden>
      <span
        className={cn(
          TILE,
          "flex h-[4.25rem] w-28 -rotate-4 translate-y-1 flex-col gap-2 rounded-xl p-2.5",
        )}
      >
        <span className="flex gap-1">
          <span className="size-1.5 rounded-full bg-foreground/15" />
          <span className="size-1.5 rounded-full bg-foreground/15" />
          <span className="size-1.5 rounded-full bg-foreground/15" />
        </span>
        <span className="flex flex-col gap-2 pt-0.5">{rows}</span>
      </span>
      <span
        className={cn(
          TILE,
          "z-10 -ml-5 flex h-[5.25rem] w-12 rotate-6 -translate-y-1 flex-col gap-2 rounded-xl px-2 pt-2",
        )}
      >
        <span className="mx-auto h-1 w-4 rounded-full bg-foreground/15" />
        <span className="flex flex-col gap-2 pt-1">{rows}</span>
      </span>
    </div>
  );
}
