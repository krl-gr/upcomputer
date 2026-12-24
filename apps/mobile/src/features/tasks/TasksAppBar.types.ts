import type { ReactNode } from "react";

export interface TasksAppBarProps {
  readonly title: string;
  readonly titleContent?: ReactNode;
  readonly create: {
    readonly accessibilityLabel: string;
    readonly disabled: boolean;
    readonly onPress: () => void;
  };
  /** The iOS toolbar's menu elements: the view picker, then the view's filters or options. */
  readonly menu: {
    readonly accessibilityLabel: string;
    readonly applied: boolean;
    readonly sections: ReactNode;
  };
}
