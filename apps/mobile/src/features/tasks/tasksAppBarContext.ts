import { createContext } from "react";

/**
 * Android: the Tasks tab draws its bar from the view's toolbar, so the bar holds the view's +
 * and menu. Elsewhere, such as the chat side panel, the Tasks list has no bar of its own.
 */
export const TasksOwnsAppBarContext = createContext(false);
