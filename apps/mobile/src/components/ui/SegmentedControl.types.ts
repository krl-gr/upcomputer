export interface SegmentedControlProps<Value extends number | string> {
  readonly options: readonly {
    readonly value: Value;
    readonly label: string;
    readonly accessibilityLabel?: string;
    /** Fork: a small dot after the label. Say what it means in `accessibilityLabel`. Card only on iOS. */
    readonly dot?: boolean;
  }[];
  readonly selected: Value;
  readonly onSelect: (value: Value) => void;
  /** Compact uses a 32-point capsule; default uses 36 points on iOS and 40 on Android. */
  readonly size?: "default" | "compact";
  readonly variant?: "standalone" | "card";
  readonly role?: "tab" | "button";
  readonly className?: string;
}
