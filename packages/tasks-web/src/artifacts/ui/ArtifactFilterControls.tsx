import { type ReactNode, useState } from "react";
import { LayoutGridIcon, ListIcon, MoreHorizontalIcon, SearchIcon, XIcon } from "lucide-react";
import { useGT } from "gt-react";

import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "../../../../../apps/web/src/components/ui/input-group.tsx";
import { Label } from "../../../../../apps/web/src/components/ui/label.tsx";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "../../../../../apps/web/src/components/ui/popover.tsx";
import { Switch } from "../../../../../apps/web/src/components/ui/switch.tsx";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "../../../../../apps/web/src/components/ui/toggle-group.tsx";
import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { ProjectFilterSelect } from "../../ui/ProjectFilterSelect.tsx";
import { TagFilterCombobox } from "../../ui/TagFilterCombobox.tsx";
import type { ArtifactBrowser } from "../artifactLists.ts";

interface ControlProps {
  readonly browser: ArtifactBrowser;
  /** Round buttons over the list, as in the panel, instead of the page header's. */
  readonly floating?: boolean;
}

const buttonLook = (floating: boolean | undefined) =>
  floating
    ? ({ variant: "floating", size: "icon-floating" } as const)
    : ({ variant: "outline", size: "icon-sm" } as const);

/** Everything a list of artifacts needs in its header: search, and the rest behind `•••`. */
export function ArtifactListControls(props: ControlProps) {
  return (
    <>
      <Search {...props} />
      <ViewAndFilters {...props} />
    </>
  );
}

function Search({ browser, floating }: ControlProps) {
  const gt = useGT();
  const [opened, setOpened] = useState(false);
  const close = () => {
    browser.setQuery("");
    setOpened(false);
  };
  // Words that narrow the list are never out of sight, as after the window changes its size.
  if (!opened && browser.query === "") {
    return (
      <Button
        {...buttonLook(floating)}
        aria-label={gt`Search artifacts`}
        onClick={() => setOpened(true)}
      >
        <SearchIcon />
      </Button>
    );
  }
  return (
    <InputGroup
      className={cn(
        floating
          ? "h-10 w-60 rounded-full bg-popover shadow-lg before:rounded-full dark:bg-popover"
          : "h-7 w-56 min-w-24 shrink",
      )}
    >
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        size="sm"
        autoFocus
        value={browser.query}
        placeholder={gt`Search artifacts`}
        aria-label={gt`Search artifacts`}
        onChange={(event) => browser.setQuery(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          // The page takes an Escape nobody used as "go back".
          event.preventDefault();
          close();
        }}
      />
      <InputGroupAddon align="inline-end">
        <Button variant="ghost" size="icon-xs" aria-label={gt`Close search`} onClick={close}>
          <XIcon />
        </Button>
      </InputGroupAddon>
    </InputGroup>
  );
}

function Field(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 [&_[data-slot=select-trigger]]:w-full">
      <span className="text-xs text-muted-foreground">{props.label}</span>
      {props.children}
    </div>
  );
}

function ViewAndFilters({ browser, floating }: ControlProps) {
  const gt = useGT();
  const { filterCount: count, filters, setFilters } = browser;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            {...buttonLook(floating)}
            aria-label={
              count > 0 ? gt`View and filters, ${{ count }} applied` : gt`View and filters`
            }
          />
        }
      >
        <MoreHorizontalIcon />
        {count === 0 ? null : (
          <span
            aria-hidden
            data-artifact-filtered=""
            className={cn(
              "absolute size-1.5 rounded-full bg-primary",
              floating ? "top-2 right-2" : "top-1 right-1",
            )}
          />
        )}
      </PopoverTrigger>
      <PopoverPopup align="end" padding="compact">
        <div className="flex w-56 flex-col gap-3 py-1">
          <ToggleGroup
            aria-label={gt`Show artifacts as`}
            className="w-full"
            variant="segmented"
            value={[browser.view]}
            onValueChange={(value) => {
              const next = value[0];
              if (next === "grid" || next === "list") browser.setView(next);
            }}
          >
            <ToggleGroupItem value="grid" className="flex-1 [&_svg]:size-3.5">
              <LayoutGridIcon />
              {gt`Thumbnails`}
            </ToggleGroupItem>
            <ToggleGroupItem value="list" className="flex-1 [&_svg]:size-3.5">
              <ListIcon />
              {gt`List`}
            </ToggleGroupItem>
          </ToggleGroup>
          <Field label={gt`Project`}>
            <ProjectFilterSelect
              projectGroups={browser.projectGroups}
              value={browser.projectKey}
              onChange={browser.setProjectKey}
            />
          </Field>
          <Field label={gt`Tags`}>
            <TagFilterCombobox
              tags={browser.tags}
              value={filters.tags}
              onChange={(tags) => setFilters({ ...filters, tags })}
              className="w-full"
            />
          </Field>
          {browser.besideChat ? (
            <Label className="flex items-center justify-between gap-3">
              {gt`This chat`}
              <Switch
                size="sm"
                checked={filters.thisChat}
                onCheckedChange={(thisChat) => setFilters({ ...filters, thisChat })}
              />
            </Label>
          ) : null}
          <Label className="flex items-center justify-between gap-3">
            {gt`Show archived`}
            <Switch
              size="sm"
              checked={filters.archived}
              onCheckedChange={(archived) => setFilters({ ...filters, archived })}
            />
          </Label>
          <Button
            variant="link"
            size="xs"
            className="-ml-2 self-start"
            disabled={count === 0}
            onClick={browser.reset}
          >
            {gt`Reset`}
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
