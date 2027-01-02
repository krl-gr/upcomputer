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
    /** Closes the open menu on Android, where a held row can still turn into a drag. */
    readonly dismissed?: boolean;
    /**
     * A code-shaped name, such as `thread.actions`, that tap analytics reports for each choice.
     * `null` reports nothing: `onPressAction` reports each choice itself, under its own name.
     */
    readonly track?: string | null;
    /**
     * What the menu acts on, for rows a list reuses. A new key closes an open menu, so its
     * actions cannot run on the row's next item.
     */
    readonly resetKey?: string;
  };
