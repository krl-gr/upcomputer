import { useState } from "react";
import { useGT, useMessages } from "gt-react";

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
import { formatRelativeTimeLabel } from "../../../../../apps/web/src/timestampFormat.ts";
import { type Artifact, currentVersion, versionOf } from "../model.ts";
import { ArtifactFrame } from "./ArtifactFrame.tsx";

export interface ComparePair {
  readonly from: number;
  readonly to: number;
}

export type CompareLayout = "split" | "flip";

/** The viewer header shows this in place of Preview and Data while two versions are compared. */
export function CompareLayoutToggle(props: {
  readonly value: CompareLayout;
  readonly onChange: (layout: CompareLayout) => void;
}) {
  const gt = useGT();
  return (
    <ToggleGroup
      className="me-1"
      aria-label={gt`Compare layout`}
      value={[props.value]}
      onValueChange={(value) => {
        const next = value[0];
        if (next === "split" || next === "flip") props.onChange(next);
      }}
    >
      <ToggleGroupItem value="split">{gt`Side by side`}</ToggleGroupItem>
      <ToggleGroupItem value="flip">{gt`Flip`}</ToggleGroupItem>
    </ToggleGroup>
  );
}

/** Two versions side by side at the same scroll place, or one at a time to flip between. */
export function ArtifactCompare(props: {
  readonly artifact: Artifact;
  readonly pair: ComparePair;
  readonly layout: CompareLayout;
  readonly onPairChange: (pair: ComparePair) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { artifact, pair, layout } = props;
  const [side, setSide] = useState<"from" | "to">("to");
  const [scroll, setScroll] = useState<{ readonly by: "from" | "to"; readonly top: number }>();
  const picker = (which: "from" | "to") => (
    <Select
      value={String(pair[which])}
      onValueChange={(value) => {
        if (value) props.onPairChange({ ...pair, [which]: Number(value) });
      }}
    >
      <SelectTrigger
        size="xs"
        className="w-auto min-w-0"
        aria-label={which === "from" ? gt`Older version` : gt`Newer version`}
      >
        <SelectValue>
          <span className="tabular-nums">v{pair[which]}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {artifact.versions.toReversed().map((version) => (
          <SelectItem key={version.number} value={String(version.number)}>
            v{version.number} {version.summary}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
  const pane = (which: "from" | "to") => {
    const version = versionOf(artifact, pair[which]);
    return (
      <section
        key={which}
        aria-label={gt`Version ${{ version: version.number }}`}
        className="flex min-w-0 flex-1 flex-col"
        data-compare-pane={which}
      >
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border/60 ps-2 pe-3 text-xs text-muted-foreground">
          {picker(which)}
          {version.number === currentVersion(artifact).number ? <span>{gt`Latest`}</span> : null}
          <span className="ms-auto truncate">
            {formatRelativeTimeLabel(version.createdAt, undefined, m)}
          </span>
        </div>
        <ArtifactFrame
          artifact={artifact}
          version={version}
          {...(scroll && scroll.by !== which ? { scrollTop: scroll.top } : {})}
          onScroll={(top) => {
            // The side that follows reports its own move; that is not a new one.
            if (scroll && Math.abs(scroll.top - top) < 2) return;
            setScroll({ by: which, top });
          }}
        />
      </section>
    );
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-artifact-compare="">
      {layout === "split" ? (
        <div className="flex min-h-0 flex-1 divide-x divide-border">
          {pane("from")}
          {pane("to")}
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1">
          {pane(side)}
          <div className="absolute inset-x-0 bottom-3 flex justify-center">
            <ToggleGroup
              className="border border-border bg-popover shadow-md"
              aria-label={gt`Version on screen`}
              value={[side]}
              onValueChange={(value) => {
                const next = value[0];
                if (next === "from" || next === "to") setSide(next);
              }}
            >
              <ToggleGroupItem value="from">v{pair.from}</ToggleGroupItem>
              <ToggleGroupItem value="to">v{pair.to}</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
      )}
    </div>
  );
}
