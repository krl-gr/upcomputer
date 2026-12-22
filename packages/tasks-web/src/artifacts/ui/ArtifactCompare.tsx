import { useState } from "react";
import { Columns2Icon, SquareIcon } from "lucide-react";
import { useGT } from "gt-react";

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
import { type Artifact, versionOf } from "../model.ts";
import { ArtifactFrame } from "./ArtifactFrame.tsx";
import { ArtifactPill } from "./ArtifactPill.tsx";

export interface ComparePair {
  readonly from: number;
  readonly to: number;
}

export type CompareLayout = "split" | "flip";

/** In the floating pill while two versions are compared. */
export function CompareLayoutToggle(props: {
  readonly value: CompareLayout;
  readonly onChange: (layout: CompareLayout) => void;
}) {
  const gt = useGT();
  return (
    <ToggleGroup
      className="-ms-2.5 rounded-full *:rounded-full"
      aria-label={gt`Compare layout`}
      value={[props.value]}
      onValueChange={(value) => {
        const next = value[0];
        if (next === "split" || next === "flip") props.onChange(next);
      }}
    >
      <ToggleGroupItem value="split" aria-label={gt`Side by side`} title={gt`Side by side`}>
        <Columns2Icon />
      </ToggleGroupItem>
      <ToggleGroupItem value="flip" aria-label={gt`Flip`} title={gt`Flip`}>
        <SquareIcon />
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

/** The pages' own bottom controls move up over the version labels. */
const LABELS_INSET = 40;

/**
 * Two versions side by side at the same scroll place, or one at a time to flip between.
 * The pages run edge to edge; each version's label floats in its bottom left corner.
 */
export function ArtifactCompare(props: {
  readonly artifact: Artifact;
  readonly pair: ComparePair;
  readonly layout: CompareLayout;
  readonly onPairChange: (pair: ComparePair) => void;
  readonly onEscape: () => void;
}) {
  const gt = useGT();
  const { artifact, pair, layout } = props;
  const [side, setSide] = useState<"from" | "to">("to");
  const [scroll, setScroll] = useState<{ readonly by: "from" | "to"; readonly top: number }>();
  const picker = (which: "from" | "to") => (
    <ArtifactPill state={`compare-${which}`}>
      <Select
        value={String(pair[which])}
        onValueChange={(value) => {
          if (value) props.onPairChange({ ...pair, [which]: Number(value) });
        }}
      >
        <SelectTrigger
          size="xs"
          variant="ghost"
          className="-mx-2.5 w-auto min-w-0 rounded-full"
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
    </ArtifactPill>
  );
  const pane = (which: "from" | "to") => {
    const version = versionOf(artifact, pair[which]);
    return (
      <section
        key={which}
        aria-label={gt`Version ${{ version: version.number }}`}
        className="relative flex min-w-0 flex-1 flex-col"
        data-compare-pane={which}
      >
        <ArtifactFrame
          artifact={artifact}
          version={version}
          insetBottom={LABELS_INSET}
          onEscape={props.onEscape}
          {...(scroll && scroll.by !== which ? { scrollTop: scroll.top } : {})}
          onScroll={(top) => {
            // The side that follows reports its own move; that is not a new one.
            if (scroll && Math.abs(scroll.top - top) < 2) return;
            setScroll({ by: which, top });
          }}
        />
        {layout === "split" ? (
          <div className="absolute bottom-4 left-3 z-10">{picker(which)}</div>
        ) : null}
      </section>
    );
  };
  if (layout === "split") {
    return (
      <div className="flex min-h-0 flex-1 divide-x divide-border" data-artifact-compare="">
        {pane("from")}
        {pane("to")}
      </div>
    );
  }
  return (
    <div className="relative flex min-h-0 flex-1" data-artifact-compare="">
      {pane(side)}
      <div className="absolute bottom-4 left-3 z-10">
        <ArtifactPill state="compare-flip">
          <ToggleGroup
            className="-mx-2.5 rounded-full *:rounded-full"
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
        </ArtifactPill>
      </div>
    </div>
  );
}
