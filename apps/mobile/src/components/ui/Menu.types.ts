import type { MenuView } from "@react-native-menu/menu";
import type { ComponentProps, ReactNode } from "react";
import type { AccessibilityProps } from "react-native";

export type MenuProps = Omit<ComponentProps<typeof MenuView>, "children" | "themeVariant"> &
  Pick<AccessibilityProps, "accessible" | "accessibilityLabel" | "accessibilityRole"> & {
    readonly children: ReactNode;
    readonly className?: string;
    /** Closes the open menu on Android, where a held row can still turn into a drag. */
    readonly dismissed?: boolean;
    /**
     * A code-shaped name, such as `thread.actions`, that tap analytics reports for each choice.
     * `null` reports nothing: `onPressAction` reports each choice itself, under its own name.
     */
    readonly track?: string | null;
  };
