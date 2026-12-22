import { type ReactNode, useState } from "react";
import { LayoutGridIcon, ListFilterIcon, ListIcon, SearchIcon, XIcon } from "lucide-react";
import { useGT, useMessages } from "gt-react";

import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "../../../../../apps/web/src/components/ui/input-group.tsx";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "../../../../../apps/web/src/components/ui/popover.tsx";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../../../apps/web/src/components/ui/select.tsx";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "../../../../../apps/web/src/components/ui/toggle-group.tsx";
import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { FloatingActions } from "../../ui/FloatingActions.tsx";
import { ARCHIVE_OPTIONS } from "../../ui/pageFilters.ts";
import { TagFilterCombobox } from "../../ui/TagFilterCombobox.tsx";
import {
  type ArtifactFilters,
  type ArtifactListView,
  DEFAULT_ARTIFACT_FILTERS,
} from "../artifactLists.ts";

interface FilterProps {
  readonly filters: ArtifactFilters;
  readonly onFiltersChange: (filters: ArtifactFilters) => void;
  readonly tags: ReadonlyArray<string>;
}

interface ViewProps {
  readonly view: ArtifactListView;
  readonly onViewChange: (view: ArtifactListView) => void;
}

/** Thumbnails or List: icons alone in the page's toolbar, with words in the panel's popover. */
export function ArtifactViewSwitch(props: ViewProps & { readonly compact?: boolean }) {
  const gt = useGT();
  const item = (value: ArtifactListView, label: string, icon: ReactNode) => (
    <ToggleGroupItem
      value={value}
      aria-label={label}
      className={cn("[&_svg]:size-3.5", props.compact ? "px-2" : "flex-1")}
      {...(props.compact ? { title: label } : {})}
    >
      {icon}
      {props.compact ? null : label}
    </ToggleGroupItem>
  );
  return (
    <ToggleGroup
      aria-label={gt`Show artifacts as`}
      className={props.compact ? "shrink-0" : "w-full"}
      variant={props.compact ? "segmented-outline" : "segmented"}
      value={[props.view]}
      onValueChange={(value) => {
        const next = value[0];
        if (next === "grid" || next === "list") props.onViewChange(next);
      }}
    >
      {item("grid", gt`Thumbnails`, <LayoutGridIcon />)}
      {item("list", gt`List`, <ListIcon />)}
    </ToggleGroup>
  );
}

function ArchiveSelect(props: FilterProps & { readonly className: string }) {
  const gt = useGT();
  const m = useMessages();
  return (
    <Select
      value={props.filters.archive}
      onValueChange={(value) => {
        const option = ARCHIVE_OPTIONS.find((candidate) => candidate.value === value);
        if (option) props.onFiltersChange({ ...props.filters, archive: option.value });
      }}
    >
      <SelectTrigger className={props.className} size="sm" aria-label={gt`Filter by archive`}>
        <SelectValue>
          {m(ARCHIVE_OPTIONS.find((option) => option.value === props.filters.archive)?.label)}
        </SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {ARCHIVE_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {m(option.label)}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

export function ArtifactSearch(props: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly className?: string;
  readonly onClose?: () => void;
}) {
  const gt = useGT();
  return (
    <InputGroup className={cn("h-7", props.className)}>
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        size="sm"
        // The floating search opens to be typed in; the page's search waits for a click.
        autoFocus={props.onClose !== undefined}
        value={props.value}
        placeholder={gt`Search artifacts`}
        aria-label={gt`Search artifacts`}
        onChange={(event) => props.onChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") props.onClose?.();
        }}
      />
      {props.onClose ? (
        <InputGroupAddon align="inline-end">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={gt`Close search`}
            onClick={props.onClose}
          >
            <XIcon />
          </Button>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}

/** Search and filters over the list's bottom right corner: the panel, and the page on a narrow window. */
export function ArtifactListActions(props: {
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const [searching, setSearching] = useState(false);
  return (
    <FloatingActions>
      {searching ? (
        <ArtifactSearch
          className="h-10 w-60 rounded-full bg-popover shadow-lg before:rounded-full"
          value={props.query}
          onChange={props.onQueryChange}
          onClose={() => {
            props.onQueryChange("");
            setSearching(false);
          }}
        />
      ) : (
        <Button
          variant="floating"
          size="icon-floating"
          aria-label={gt`Search artifacts`}
          onClick={() => setSearching(true)}
        >
          <SearchIcon />
        </Button>
      )}
      {props.children}
    </FloatingActions>
  );
}

/** The page header's filters, in a row after the project select. */
export function ArtifactFilterRow(props: FilterProps) {
  return (
    <>
      <TagFilterCombobox
        tags={props.tags}
        value={props.filters.tags}
        onChange={(tags) => props.onFiltersChange({ ...props.filters, tags })}
      />
      <ArchiveSelect {...props} className="w-44 shrink-0" />
    </>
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

/** The panel's round filter button, with the same popover as Tasks: how to show, then what. */
export function ArtifactFiltersButton(
  props: FilterProps &
    ViewProps & {
      readonly projectSelect: ReactNode;
      readonly projectChosen: boolean;
      readonly onReset: () => void;
    },
) {
  const gt = useGT();
  const count = [
    props.projectChosen,
    props.filters.tags.length > 0,
    props.filters.archive !== DEFAULT_ARTIFACT_FILTERS.archive,
  ].filter(Boolean).length;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="floating"
            size="icon-floating"
            aria-label={
              count > 0 ? gt`View and filters, ${{ count }} applied` : gt`View and filters`
            }
          />
        }
      >
        <ListFilterIcon />
        {count === 0 ? null : (
          <span className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[11px] leading-none font-medium text-primary-foreground tabular-nums">
            {count}
          </span>
        )}
      </PopoverTrigger>
      <PopoverPopup align="end" padding="compact">
        <div className="flex w-56 flex-col gap-3 py-1">
          <ArtifactViewSwitch view={props.view} onViewChange={props.onViewChange} />
          <Field label={gt`Project`}>{props.projectSelect}</Field>
          <Field label={gt`Tags`}>
            <TagFilterCombobox
              tags={props.tags}
              value={props.filters.tags}
              onChange={(tags) => props.onFiltersChange({ ...props.filters, tags })}
              className="w-full"
            />
          </Field>
          <Field
            label={gt({ context: "filter label: which tasks to show, active or archived" })`Show`}
          >
            <ArchiveSelect {...props} className="w-full" />
          </Field>
          <Button
            variant="link"
            size="xs"
            className="self-start"
            disabled={count === 0}
            onClick={props.onReset}
          >
            {gt`Reset`}
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
