// Match the sidebar gap during a drag, before pointer-up commits its visibility.
// A macOS thread pop-out has no sidebar, so its title bar starts after the native window buttons.
export const COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS =
  "[[data-popout-window-buttons]_&]:pl-[var(--desktop-window-controls-inset,90px)] [[data-sidebar-state=collapsed]:not([data-sidebar-drag-state=expanded])_&]:pl-[var(--workspace-titlebar-content-left)] [[data-sidebar-drag-state=collapsed]_&]:pl-[var(--workspace-titlebar-content-left)] max-md:[[data-sidebar-state=expanded]_&]:pl-[var(--workspace-titlebar-content-left)] [[data-sidebar-drag-state]_&]:transition-none!";

/**
 * Starts a right-aligned sheet's top row after the macOS window buttons and the sidebar toggle,
 * which stay on top of it. The sheet's distance from the left edge already clears part of them.
 */
export const SHEET_TITLEBAR_INSET_CLASS =
  "pl-[max(0.5rem,calc(var(--desktop-window-controls-inset,0px)+var(--workspace-titlebar-control-size)+var(--workspace-titlebar-control-gap)-(100vw-100%)))]";
