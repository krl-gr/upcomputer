import type { MenuView } from "@react-native-menu/menu";
import type { ComponentProps, ReactNode } from "react";
import type { ViewProps } from "react-native";

export type MenuProps = Omit<ComponentProps<typeof MenuView>, "children" | "themeVariant"> &
  Pick<
    ViewProps,
    | "accessible"
    | "accessibilityActions"
    | "accessibilityLabel"
    | "accessibilityRole"
    | "onAccessibilityAction"
  > & {
    readonly children: ReactNode;
    readonly className?: string;
    /**
     * A code-shaped name, such as `thread.actions`, that tap analytics reports for each choice.
     * `null` reports nothing: `onPressAction` reports each choice itself, under its own name.
     */
    readonly track?: string | null;
  };
