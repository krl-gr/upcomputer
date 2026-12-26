import type { Ref } from "react";

export interface SearchCloseObserverCommands {
  readonly watch: () => void;
}

export function SearchCloseObserver(_props: {
  readonly ref?: Ref<SearchCloseObserverCommands>;
  readonly onClose: () => void;
}) {
  return null;
}
