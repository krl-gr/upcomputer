import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { act, render } from "../../test/render";
import { isMacPlatform } from "../lib/utils";
import { AppSidebarLayout } from "./AppSidebarLayout";
import { useSidebar } from "./ui/sidebar";

const STORAGE_KEYS = [
  "chat_thread_sidebar_open",
  "chat_thread_sidebar_width",
  "upcomputer:sidebar-compact",
];

const clearSidebarStorage = () => {
  for (const key of STORAGE_KEYS) localStorage.removeItem(key);
};

function setup(stored: Record<string, string> = {}) {
  clearSidebarStorage();
  for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
  return { [Symbol.dispose]: clearSidebarStorage };
}

const pressToggle = () => {
  const mod = isMacPlatform(navigator.platform) ? "Meta" : "Control";
  return userEvent.keyboard(`{${mod}>}b{/${mod}}`);
};

const readMode = (container: Element) => {
  const wrapper = container.querySelector<HTMLElement>('[data-slot="sidebar-wrapper"]')!;
  return [wrapper.dataset.sidebarState, wrapper.dataset.sidebarCompact];
};

function HideSidebar() {
  const { setOpen } = useSidebar();
  return (
    <button type="button" onClick={() => setOpen(false)}>
      Hide
    </button>
  );
}

describe("adaptive sidebar on desktop", () => {
  it("switches once per shortcut and once per menu action, from a sidebar saved as closed", async () => {
    await page.viewport(1280, 800);
    using _storage = setup({ chat_thread_sidebar_open: "false" });
    const menuListeners = new Set<(action: string) => void>();
    vi.stubGlobal("desktopBridge", {
      getLocalEnvironmentEnabled: () => true,
      onMenuAction: (listener: (action: string) => void) => {
        menuListeners.add(listener);
        return () => menuListeners.delete(listener);
      },
    });
    using _bridge = { [Symbol.dispose]: () => vi.unstubAllGlobals() };
    await using screen = await render(<AppSidebarLayout>{null}</AppSidebarLayout>);

    // No toggle button shows on desktop, so a closed sidebar would have no visible way back.
    expect(readMode(screen.container)).toEqual(["expanded", "false"]);
    await pressToggle();
    await vi.waitFor(() => expect(readMode(screen.container)).toEqual(["expanded", "true"]));
    await act(() => {
      for (const listener of menuListeners) listener("sidebar.toggle");
    });
    expect(readMode(screen.container)).toEqual(["expanded", "false"]);
  });

  it("brings back a sidebar that a page hid", async () => {
    await page.viewport(1280, 800);
    using _storage = setup();
    await using screen = await render(
      <AppSidebarLayout>
        <HideSidebar />
      </AppSidebarLayout>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Hide" }));
    await vi.waitFor(() => expect(readMode(screen.container)).toEqual(["collapsed", "false"]));
    await pressToggle();
    await vi.waitFor(() => expect(readMode(screen.container)).toEqual(["expanded", "false"]));

    await userEvent.click(screen.getByRole("button", { name: "Hide" }));
    const handle = screen.getByRole("button", { name: "Show sidebar" });
    await userEvent.hover(handle);
    await vi.waitFor(() => expect(getComputedStyle(handle.element()).opacity).toBe("1"));
    await userEvent.click(handle);
    await vi.waitFor(() => expect(readMode(screen.container)).toEqual(["expanded", "false"]));
    expect(screen.container.querySelector('[data-slot="sidebar-restore-edge"]')).toBeNull();
  });

  it("stops at the icon column when its edge is dragged to the window's edge", async () => {
    await page.viewport(1280, 800);
    using _storage = setup();
    await using screen = await render(<AppSidebarLayout>{null}</AppSidebarLayout>);
    const rail = screen.container.querySelector<HTMLElement>('[data-sidebar="rail"]')!;
    const start = rail.getBoundingClientRect();
    const pointer = (type: string, clientX: number) =>
      rail.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX,
          clientY: 400,
          pointerId: 1,
        }),
      );
    using _capture = vi.spyOn(rail, "setPointerCapture").mockImplementation(() => {});
    await act(() => {
      pointer("pointerdown", start.left);
      pointer("pointermove", start.left - 300);
      pointer("pointerup", start.left - 300);
    });
    await vi.waitFor(() => expect(readMode(screen.container)).toEqual(["expanded", "true"]));
  });
});
