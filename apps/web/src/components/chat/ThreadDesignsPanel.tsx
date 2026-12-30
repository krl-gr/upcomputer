import {
  type DesignKind,
  type DesignRow,
  parseDesignUrl,
  removeDesign,
  renameDesign,
  restoreDesign,
  saveDesign,
} from "@t3tools/client-runtime/design-links";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type M, msg, T, useGT, useMessages, Var } from "gt-react";
import {
  AppWindowIcon,
  ComponentIcon,
  CopyIcon,
  EllipsisIcon,
  FileIcon,
  FrameIcon,
  GlobeIcon,
  PencilIcon,
  PlusIcon,
  ShapesIcon,
  Trash2Icon,
} from "lucide-react";
import { type MouseEvent, useEffect, useRef, useState } from "react";

import { writeTextToClipboard } from "../../hooks/useCopyToClipboard";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuItemLabel, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { stackedThreadToast, toastManager } from "../ui/toast";
import {
  canOpenDesignApp,
  DESIGN_PROVIDER_NAMES,
  openDesign,
  updateThreadDesigns,
  useThreadDesigns,
} from "./threadDesigns";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import {
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
  THREAD_DETAILS_PANEL_LOCKED_ROW_CLASS,
} from "./threadDetailsPanelStyles";

// A first click waits this long, so a double-click renames instead of opening.
const DOUBLE_CLICK_MS = 220;

const KIND_ICONS = {
  "paper-page": FrameIcon,
  "paper-file": FileIcon,
  magicpath: ComponentIcon,
  mainframe: ShapesIcon,
} satisfies Record<DesignKind, unknown>;
const DEFAULT_NAMES = {
  "paper-page": msg("Paper page"),
  "paper-file": msg("Paper file"),
  magicpath: msg("MagicPath canvas"),
  mainframe: msg("Mainframe file"),
} satisfies Record<DesignKind, unknown>;

const LINK_CLIPBOARD_TARGET = {
  target: "link",
  unavailableMessage: msg("Clipboard API is unavailable while copying link."),
  failureMessage: msg("Failed to copy link to the clipboard."),
};

const designName = (row: Pick<DesignRow, "name" | "kind">, m: M) =>
  row.name ?? m(DEFAULT_NAMES[row.kind]);

interface ThreadDesignsPanelProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly adding: boolean;
  readonly onAddingChange: (adding: boolean) => void;
}

/** Paper, MagicPath and Mainframe designs the thread mentions or the user saved. Hidden while there are none. */
export function ThreadDesignsPanel(props: ThreadDesignsPanelProps) {
  const gt = useGT();
  const m = useMessages();
  const threadRef = scopeThreadRef(props.environmentId, props.threadId);
  const { rows, overrides, update } = useThreadDesigns(threadRef);
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const openTimer = useRef<number | undefined>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Cancel a pending single-click open when the panel unmounts.
  useEffect(() => () => window.clearTimeout(openTimer.current), []);

  if (rows.length === 0 && !props.adding) return null;

  const reportFailure = (title: string, error: unknown) => {
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title,
        description: thrownErrorMessage(error, m) ?? String(error),
      }),
    );
  };

  const open = (row: DesignRow, inBrowser: boolean) => {
    void openDesign(row, inBrowser).catch((error: unknown) =>
      reportFailure(gt`Unable to open ${{ name: designName(row, m) }}`, error),
    );
  };

  const clickRow = (row: DesignRow, event: MouseEvent) => {
    window.clearTimeout(openTimer.current);
    if (event.detail > 1) return;
    const inBrowser = event.altKey;
    if (event.detail === 0) open(row, inBrowser);
    else openTimer.current = window.setTimeout(() => open(row, inBrowser), DOUBLE_CLICK_MS);
  };

  const startRename = (key: string) => {
    window.clearTimeout(openTimer.current);
    setRenamingKey(key);
  };

  const finishRename = (row: DesignRow, value: string) => {
    setRenamingKey(null);
    if (value.trim() !== designName(row, m))
      update((current) => renameDesign(current, row.key, value));
  };

  const remove = (row: DesignRow) => {
    const previous = overrides[row.key];
    update((current) => removeDesign(current, row.key));
    const toastId = toastManager.add(
      stackedThreadToast({
        type: "info",
        title: gt`Removed ${{ name: designName(row, m) }} from Designs`,
        actionProps: {
          children: gt`Undo`,
          onClick: () => {
            toastManager.close(toastId);
            updateThreadDesigns(threadRef, (current) => restoreDesign(current, row.key, previous));
          },
        },
      }),
    );
  };

  return (
    <ThreadDetailsSection
      headingId="thread-details-designs-heading"
      title={gt({
        context: "thread details section: linked Paper, MagicPath and Mainframe designs",
      })`Designs`}
      actions={
        <Menu>
          <MenuTrigger
            render={
              <ThreadDetailsControl
                size="icon-xs"
                variant="ghost"
                part="icon"
                aria-label={gt`Designs actions`}
              />
            }
          >
            <EllipsisIcon className="size-3.5" />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem onClick={() => props.onAddingChange(true)}>
              <PlusIcon />
              <MenuItemLabel>
                <T>Add design link…</T>
              </MenuItemLabel>
            </MenuItem>
          </MenuPopup>
        </Menu>
      }
    >
      <div data-thread-designs-panel>
        {rows.length > 0 ? (
          <ul className="m-0 max-h-[13.5rem] list-none overflow-y-auto p-0">
            {rows.map((row) => {
              const Icon = KIND_ICONS[row.kind];
              const name = designName(row, m);
              const provider = DESIGN_PROVIDER_NAMES[row.kind];
              const appOpens = canOpenDesignApp(row);
              if (renamingKey === row.key) {
                return (
                  <li
                    key={row.key}
                    className={cn("flex items-center", THREAD_DETAILS_PANEL_LOCKED_ROW_CLASS)}
                  >
                    <Icon aria-hidden className={THREAD_DETAILS_PANEL_ICON_CLASS} />
                    <Input
                      size="compact"
                      aria-label={gt`Design name`}
                      defaultValue={name}
                      autoFocus
                      onFocus={(event) => event.currentTarget.select()}
                      onBlur={(event) => finishRename(row, event.currentTarget.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") finishRename(row, event.currentTarget.value);
                        else if (event.key === "Escape") {
                          event.stopPropagation();
                          // A blur while the input unmounts then saves the unchanged name.
                          event.currentTarget.value = name;
                          setRenamingKey(null);
                        }
                      }}
                    />
                  </li>
                );
              }
              return (
                <li key={row.key} className="group relative flex items-center rounded-lg">
                  <ThreadDetailsControl
                    size="sm"
                    variant="ghost"
                    part="row"
                    title={row.url}
                    onClick={(event) => clickRow(row, event)}
                    onDoubleClick={() => startRename(row.key)}
                    onKeyDown={(event) => {
                      if (event.key !== "F2") return;
                      event.preventDefault();
                      startRename(row.key);
                    }}
                  >
                    <Icon aria-hidden className={THREAD_DETAILS_PANEL_ICON_CLASS} />
                    <span
                      className={cn(THREAD_DETAILS_PANEL_LABEL_CLASS, "min-w-0 flex-1 truncate")}
                    >
                      {name}
                    </span>
                    <span className="ms-auto flex min-w-12 shrink-0 items-center justify-end gap-1.5 pe-1.5 text-2xs font-normal tabular-nums text-muted-foreground group-focus-within:opacity-0 group-hover:opacity-0 group-has-data-popup-open:opacity-0">
                      {row.artboardCount > 1 ? (
                        <span
                          aria-label={gt`${{ count: row.artboardCount }} artboards`}
                          className="text-muted-foreground/70"
                        >
                          {row.artboardCount}
                        </span>
                      ) : null}
                      {provider}
                    </span>
                  </ThreadDetailsControl>
                  <div className="pointer-events-none absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 group-has-data-popup-open:pointer-events-auto group-has-data-popup-open:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100">
                    <SharedTooltipTrigger
                      render={
                        <ThreadDetailsControl
                          size="icon-xs"
                          variant="ghost"
                          part="icon"
                          aria-label={
                            appOpens
                              ? gt`Open ${{ name }} in ${{ app: provider }}`
                              : gt`Open ${{ name }} in browser`
                          }
                          onClick={(event) => open(row, event.altKey)}
                        >
                          {appOpens ? (
                            <AppWindowIcon className="size-3.5" />
                          ) : (
                            <GlobeIcon className="size-3.5" />
                          )}
                        </ThreadDetailsControl>
                      }
                      label={
                        appOpens ? (
                          <T>
                            Open in <Var>{provider}</Var>
                          </T>
                        ) : (
                          <T>Open in browser</T>
                        )
                      }
                    />
                    <Menu>
                      <MenuTrigger
                        render={
                          <ThreadDetailsControl
                            size="icon-xs"
                            variant="ghost"
                            part="icon"
                            aria-label={gt`Actions for ${{ name }}`}
                          />
                        }
                      >
                        <EllipsisIcon className="size-3.5" />
                      </MenuTrigger>
                      <MenuPopup align="end">
                        {appOpens ? (
                          <MenuItem onClick={() => open(row, false)}>
                            <AppWindowIcon />
                            <MenuItemLabel>
                              <T>
                                Open in <Var>{provider}</Var>
                              </T>
                            </MenuItemLabel>
                          </MenuItem>
                        ) : null}
                        <MenuItem onClick={() => open(row, true)}>
                          <GlobeIcon />
                          <MenuItemLabel>
                            <T>Open in browser</T>
                          </MenuItemLabel>
                        </MenuItem>
                        <MenuSeparator />
                        <MenuItem onClick={() => startRename(row.key)}>
                          <PencilIcon />
                          <MenuItemLabel>
                            <T>Rename</T>
                          </MenuItemLabel>
                        </MenuItem>
                        <MenuItem
                          onClick={() =>
                            void writeTextToClipboard(row.url, LINK_CLIPBOARD_TARGET).catch(
                              (error: unknown) => reportFailure(gt`Unable to copy link`, error),
                            )
                          }
                        >
                          <CopyIcon />
                          <MenuItemLabel>
                            <T>Copy link</T>
                          </MenuItemLabel>
                        </MenuItem>
                        <MenuSeparator />
                        <MenuItem variant="destructive" onClick={() => remove(row)}>
                          <Trash2Icon />
                          <MenuItemLabel>
                            <T>Remove</T>
                          </MenuItemLabel>
                        </MenuItem>
                      </MenuPopup>
                    </Menu>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
        {props.adding ? (
          <AddDesignForm
            rows={rows}
            onCancel={() => props.onAddingChange(false)}
            onAdd={(url, name) => {
              const ref = parseDesignUrl(url);
              if (ref === null) return;
              update((current) => saveDesign(current, ref, name));
              props.onAddingChange(false);
            }}
          />
        ) : null}
      </div>
    </ThreadDetailsSection>
  );
}

function AddDesignForm(props: {
  readonly rows: ReadonlyArray<DesignRow>;
  readonly onAdd: (url: string, name: string | undefined) => void;
  readonly onCancel: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [url, setUrl] = useState("");
  // Null until typed, so a link already in Designs shows its current name.
  const [name, setName] = useState<string | null>(null);
  const ref = url.trim() === "" ? null : parseDesignUrl(url.trim());
  const existing = ref === null ? undefined : props.rows.find((row) => row.key === ref.key);
  const invalid = url.trim() !== "" && ref === null;
  return (
    <form
      className="flex flex-col gap-1.5 p-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (ref !== null) props.onAdd(url.trim(), name ?? undefined);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        props.onCancel();
      }}
    >
      <Input
        size="compact"
        aria-label={gt`Design link`}
        aria-invalid={invalid || undefined}
        placeholder={gt`Paste a Paper, MagicPath or Mainframe link`}
        autoComplete="off"
        spellCheck={false}
        autoFocus
        value={url}
        onChange={(event) => setUrl(event.currentTarget.value)}
      />
      <Input
        size="compact"
        aria-label={gt`Name`}
        placeholder={existing ? designName(existing, m) : gt`Name`}
        autoComplete="off"
        value={name ?? existing?.name ?? ""}
        onChange={(event) => setName(event.currentTarget.value)}
      />
      <p
        className={cn(
          "px-0.5 text-2xs",
          invalid ? "text-destructive-foreground" : "text-muted-foreground",
        )}
      >
        {invalid ? (
          <T>Not a Paper, MagicPath or Mainframe link.</T>
        ) : existing ? (
          <T>Already in Designs.</T>
        ) : (
          <T>Artboard, page, node or file links work.</T>
        )}
      </p>
      <div className="flex items-center justify-end gap-1">
        <Button type="button" size="xs" variant="ghost" onClick={props.onCancel}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" size="xs" disabled={ref === null}>
          {existing ? <T>Save</T> : <T>Add</T>}
        </Button>
      </div>
    </form>
  );
}
