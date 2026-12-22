import type { ReactNode } from "react";
import { ListFilterIcon, SearchIcon, XIcon } from "lucide-react";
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
import { cn } from "../../../../../apps/web/src/lib/utils.ts";
import { ARCHIVE_OPTIONS } from "../../ui/pageFilters.ts";
import { TagFilterCombobox } from "../../ui/TagFilterCombobox.tsx";
import { type ArtifactFilters, DEFAULT_ARTIFACT_FILTERS } from "./useArtifactList.ts";

interface FilterProps {
  readonly filters: ArtifactFilters;
  readonly onFiltersChange: (filters: ArtifactFilters) => void;
  readonly tags: ReadonlyArray<string>;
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

/** The panel's round filter button, with the same popover as Tasks and three fields. */
export function ArtifactFiltersButton(
  props: FilterProps & {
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
            aria-label={count > 0 ? gt`Filters, ${{ count }} applied` : gt`Filters`}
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
