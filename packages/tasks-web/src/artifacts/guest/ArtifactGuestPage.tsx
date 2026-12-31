import { type FormEvent, type MouseEvent, useEffect, useEffectEvent, useState } from "react";
import { GUEST_NAME_MAX_LENGTH } from "@t3tools/contracts/guestShare";
import { createGuestSaves } from "@t3tools/tasks-client/artifacts/guestSaves";
import {
  ARTIFACT_GUEST_PARAM,
  type ArtifactGuestView,
} from "@t3tools/tasks-contracts/artifactGuestPage";
import * as Option from "effect/Option";
import { msg, T, useGT, useMessages } from "gt-react";

import { formatGuestExpiry } from "../../../../../apps/web/src/components/guest/guestStream.logic.ts";
import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import { Input } from "../../../../../apps/web/src/components/ui/input.tsx";
import { toastManager } from "../../../../../apps/web/src/components/ui/toast.tsx";
import { useDeadlinePassed } from "../../../../../apps/web/src/hooks/useDeadline.ts";
import { useNowMinute } from "../../../../../apps/web/src/hooks/useNowMinute.ts";
import { textDirection } from "../../../../../apps/web/src/textDirection.ts";
import { ArtifactFrame } from "../ui/ArtifactFrame.tsx";
import { useFollowPageLink } from "../ui/useFollowPageLink.ts";
import {
  guestUrl,
  type LoadedGuestPage,
  loadGuestPage,
  readGuestEvent,
  redeemGuestLink,
  saveGuestState,
} from "./guestRequests.ts";

interface Entry {
  readonly linkId: string;
  /** The unspent link, which comes in the hash so that no server log has it. */
  readonly credential: string | null;
}
let entry: Entry | null = null;

/** Reads the link once and takes it out of the address; a reload finds the session by its id. */
function takeEntry(): Entry {
  if (entry === null) {
    let credential = "";
    try {
      credential = decodeURIComponent(window.location.hash.slice(1)).trim();
    } catch {}
    const linkId =
      credential.split(".")[0] ||
      (new URLSearchParams(window.location.search).get(ARTIFACT_GUEST_PARAM) ?? "");
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}?${new URLSearchParams({ [ARTIFACT_GUEST_PARAM]: linkId })}`,
    );
    entry = { linkId, credential: credential === "" ? null : credential };
  }
  return entry;
}

/** One shared artifact for a browser with no account, in the look of the chat's guest page. */
export function ArtifactGuestPage() {
  const gt = useGT();
  const [{ linkId, credential }] = useState(takeEntry);
  const [access, setAccess] = useState<"checking" | "name" | "session">(
    credential === null ? "session" : "checking",
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the server whether this browser already opened the link
  useEffect(() => {
    if (credential === null) return;
    let live = true;
    void fetch(guestUrl("session", linkId)).then(
      ({ ok }) => live && setAccess(ok ? "session" : "name"),
      () => live && setAccess("name"),
    );
    return () => {
      live = false;
    };
  }, [credential, linkId]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- another guest link pasted into this tab changes only the hash
  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash !== "") window.location.reload();
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  return (
    <div className="flex h-dvh flex-col bg-background text-foreground" data-artifact-guest-page="">
      {access === "checking" ? (
        <Notice title={gt`Connecting...`} />
      ) : access === "name" && credential !== null ? (
        <NameForm
          credential={credential}
          onJoined={() => {
            entry = { linkId, credential: null };
            setAccess("session");
          }}
        />
      ) : (
        <Session linkId={linkId} />
      )}
    </div>
  );
}

function Notice(props: { readonly title: string; readonly detail?: string }) {
  return (
    <main className="m-auto flex max-w-sm flex-col gap-1 p-6 text-center">
      <p className="text-sm font-medium">{props.title}</p>
      {props.detail ? <p className="text-xs text-muted-foreground">{props.detail}</p> : null}
    </main>
  );
}

function NameForm(props: { readonly credential: string; readonly onJoined: () => void }) {
  const gt = useGT();
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === "" || submitting) return;
    setSubmitting(true);
    const failure = await redeemGuestLink(props.credential, name.trim());
    setSubmitting(false);
    if (failure === null) return props.onJoined();
    setError(
      failure === "offline"
        ? gt`Could not reach the server.`
        : failure === "unknown"
          ? gt`Something went wrong. Try again.`
          : failure.message,
    );
  };
  return (
    <main className="m-auto w-full max-w-xs">
      <form className="flex flex-col gap-3 p-6" onSubmit={submit}>
        <h1 className="text-base font-medium">
          <T>Open a shared artifact</T>
        </h1>
        <label className="flex flex-col gap-1.5 text-sm" htmlFor="guest-name">
          {gt`Your name`}
          <Input
            id="guest-name"
            autoFocus
            autoComplete="name"
            maxLength={GUEST_NAME_MAX_LENGTH}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {error !== null ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="inverted" disabled={submitting || name.trim() === ""}>
          <T context="verb, open a shared page">Open</T>
        </Button>
        <p className="text-xs text-muted-foreground">
          <T>The owner sees your name and what you do on this page.</T>
        </p>
      </form>
    </main>
  );
}

function Session({ linkId }: { readonly linkId: string }) {
  const gt = useGT();
  const [view, setView] = useState<ArtifactGuestView | null>(null);
  const [page, setPage] = useState<LoadedGuestPage | null>(null);
  const [end, setEnd] = useState<"ended" | "rejected" | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saves] = useState(() =>
    createGuestSaves({ send: (save) => saveGuestState(linkId, save) }),
  );
  const round = page?.round;
  const refused = useEffectEvent((savedRound: number) => {
    // A page the owner decided on, or a link that ended, says so itself.
    if (end !== null || savedRound !== view?.round) return;
    toastManager.add({
      type: "error",
      title: gt`Your last change was not saved`,
      description: gt`This page may hold more than a guest can save.`,
    });
  });
  const reviewed = useEffectEvent((next: LoadedGuestPage) => {
    if (round !== undefined && next.round !== round)
      toastManager.add({
        type: "info",
        title: gt`The owner went through what you did`,
        description: gt`The page now shows what they decided.`,
      });
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the link's event stream until it ends
  useEffect(() => {
    const stopRefused = saves.onRefused(refused);
    const stopSaves = saves.start();
    const source = new EventSource(guestUrl("stream", linkId));
    source.addEventListener("message", ({ data }: MessageEvent<string>) => {
      const event = Option.getOrNull(readGuestEvent(data));
      if (event?.type === "view") setView(event.view);
      if (event?.type !== "ended") return;
      source.close();
      setEnd("ended");
    });
    // It closes for good only on a refusal; after a lost connection it comes back by itself.
    source.addEventListener("error", () => {
      if (source.readyState === EventSource.CLOSED) setEnd("rejected");
    });
    const onLeave = () => {
      const save = saves.take();
      if (save) void saveGuestState(linkId, save, true).catch(() => {});
    };
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.removeEventListener("pagehide", onLeave);
      stopRefused();
      source.close();
      stopSaves();
    };
  }, [linkId, saves]);

  const wanted = view === null ? null : `${view.version}:${view.round}`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the version the owner's computer says is the latest
  useEffect(() => {
    if (wanted === null) return;
    let live = true;
    void loadGuestPage(linkId).then(
      (next) => {
        if (!live) return;
        reviewed(next);
        setLoadFailed(false);
        setPage({
          ...next,
          version: {
            ...next.version,
            state: JSON.stringify({
              ...(JSON.parse(next.version.state ?? "{}") as object),
              ...saves.unsaved(next.round),
            }),
          },
        });
      },
      () => live && setLoadFailed(true),
    );
    return () => {
      live = false;
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- `attempt` is Retry, which asks again
  }, [linkId, wanted, attempt, saves]);

  const title = view?.title;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- names the browser's tab
  useEffect(() => {
    if (title !== undefined) document.title = title;
  }, [title]);
  const openSite = useFollowPageLink((href) => window.open(href, "_blank", "noopener,noreferrer"));

  if (end !== null)
    return view === null ? (
      <Notice
        title={gt`This link has ended or is not valid`}
        detail={gt`Ask the owner for a new link. Each link works in one browser.`}
      />
    ) : (
      <Notice
        title={gt`This link has ended`}
        detail={gt`The owner stopped sharing this artifact, or its 24 hours are over.`}
      />
    );
  if (view === null || (page === null && !loadFailed)) return <Notice title={gt`Connecting...`} />;
  if (page === null)
    return (
      <main className="m-auto flex flex-col items-center gap-3 p-6 text-center">
        <p className="text-sm font-medium">{gt`This artifact didn't load`}</p>
        <Button variant="outline" size="sm" onClick={() => setAttempt((count) => count + 1)}>
          {gt`Retry`}
        </Button>
      </main>
    );
  return (
    <>
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2.5">
        <h1 className="min-w-0 flex-1 truncate text-sm font-medium" dir={textDirection(view.title)}>
          {view.title}
        </h1>
        <Expiry expiresAt={view.expiresAt} />
      </header>
      <main
        className="flex min-h-0 flex-1 flex-col"
        // A document's own links ask first too, as a page's do.
        onClickCapture={(event: MouseEvent) => {
          const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
          if (!link) return;
          event.preventDefault();
          event.stopPropagation();
          openSite(link.getAttribute("href") ?? "");
        }}
      >
        <ArtifactFrame
          key={`${page.version.version}:${page.round}`}
          title={view.title}
          kind={view.kind}
          page={page}
          annotating={false}
          onState={(patch) => saves.add(page.round, patch)}
          onLink={openSite}
          onPick={() => {}}
          onEscape={() => {}}
        />
      </main>
    </>
  );
}

function Expiry(props: { readonly expiresAt: string }) {
  const expired = useDeadlinePassed(Date.parse(props.expiresAt));
  const nowMinute = useNowMinute();
  const m = useMessages();
  return (
    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
      {expired
        ? m(msg("Expired"))
        : formatGuestExpiry(props.expiresAt, Date.parse(`${nowMinute}Z`), m)}
    </span>
  );
}
