import { useEffect, useRef } from "react";

import { useClientSettings } from "../hooks/useSettings";
import { type NewYearView, registerNewYearComposer, registerNewYearStage } from "./newYearTheme";

const isOn = (settings: { readonly newYearTheme: string }) => settings.newYearTheme !== "off";

/** Lets the New Year scene show through the page area this renders in. */
export function NewYearStage({
  view,
  besidePanel = false,
}: {
  readonly view: NewYearView;
  readonly besidePanel?: boolean;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the scene is drawn outside React and follows the open view
  useEffect(
    () => (marker.current ? registerNewYearStage(marker.current, view, besidePanel) : undefined),
    [view, besidePanel],
  );
  return <span ref={marker} hidden />;
}

/** Where snow settles on the composer's top edge. Renders inside the box that holds the card. */
export function NewYearComposerSnow() {
  return useClientSettings(isOn) ? (
    <span
      ref={registerNewYearComposer}
      aria-hidden
      data-new-year-snow=""
      // An attached banner covers the edge the snow lies on.
      className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0 group-has-data-[composer-banner-surface=attached]/composer-surface:hidden"
    />
  ) : null;
}
