export interface TasksAppBarProps {
  readonly title: string;
  readonly create: {
    readonly accessibilityLabel: string;
    readonly disabled: boolean;
    readonly onPress: () => void;
  };
  /** Opens the filters screen; `count` filters are on. */
  readonly filters: {
    readonly accessibilityLabel: string;
    readonly count: number;
    readonly onPress: () => void;
  };
}
