import "~/index.css";

import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

// Loaded here so its first transform stays out of a test's timeout.
import "~/components/ChatView";
import { readBrowserClientSettings } from "~/clientPersistenceStorage";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { startDefaultThemeAdoption } from "~/hooks/useDefaultTheme";
import {
  __resetClientSettingsPersistenceForTests,
  ensureClientSettingsHydrated,
} from "~/hooks/useSettings";
import { readThemePreference, setAppearanceMode, setTheme } from "~/hooks/useTheme";
import {
  getThemeDefinition,
  installCustomTheme,
  parseThemeFile,
  removeCustomThemes,
} from "~/themePalette";
import {
  ENVIRONMENT_ID,
  type FakeDriver,
  installFakeEnvironment,
  PROJECT_ID,
  threadWithHistory,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";
import { noteNewYearSend, startNewYearTheme } from "./newYearTheme";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer; the app has no other seam for it
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const DRAFT = DraftId.make("draft-new-year");
const THREAD = threadWithHistory("alpha", 1);
const root = document.documentElement;
const look = () => root.dataset.themeId;
const scene = () => document.querySelector<HTMLElement>(".new-year-scene");
const card = () => page.getByRole("region", { name: "New Year theme" });
const cardSwitch = () => card().getByRole("switch", { name: "New Year theme" });

const composerCard = () => document.querySelector<HTMLElement>("[data-chat-composer-surface]")!;

/** A move of the pointer `x` pixels along the composer's top edge, met there by `target`. */
function movePointerOverSnow(target: Element, x: number, pointerType: "mouse" | "touch") {
  const { left, top } = composerCard().getBoundingClientRect();
  const at = { clientX: left + x, clientY: top };
  target.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType, ...at }));
}

const emulate = (features: ReadonlyArray<{ readonly name: string; readonly value: string }>) =>
  cdp().send("Emulation.setEmulatedMedia", { features: [...features] });

/** A saved custom theme with only a dark palette. */
const installFrost = () =>
  installCustomTheme(
    parseThemeFile({
      version: 1,
      name: "Frost",
      appearance: "dark",
      colors: { canvas: "#101820", accent: "#7aa2f7" },
    }),
  );

/** The whole app on a new thread, with the New Year service that `appInit` starts. */
async function openNewThread(settings: Record<string, unknown> = {}) {
  await page.viewport(1280, 860);
  await emulate([{ name: "prefers-color-scheme", value: "light" }]);
  const ownTheme = readThemePreference();
  const environment = installFakeEnvironment([THREAD], { settings });
  useComposerDraftStore
    .getState()
    .setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, PROJECT_ID), DRAFT);
  const app = await openApp(`/draft/${DRAFT}`);
  const stopNewYear = startNewYearTheme();
  await expect.element(card()).toBeVisible();
  return {
    router: app.router,
    stopNewYear,
    [Symbol.asyncDispose]: async () => {
      stopNewYear();
      await app[Symbol.asyncDispose]();
      environment[Symbol.dispose]();
      // Both keep a copy in memory, past the cleared storage.
      setTheme(ownTheme);
      setAppearanceMode("system");
      removeCustomThemes(["frost"]);
      localStorage.clear();
      await emulate([]);
    },
  };
}

it("follows light and dark, and gives the app its own look back when turned off", async () => {
  await using app = await openNewThread();
  const ownLook = look();
  const ownBackground = getComputedStyle(document.body).backgroundColor;
  const ownTheme = readThemePreference();
  expect(ownLook).not.toContain("new-year");
  await expect.element(cardSwitch()).not.toBeChecked();

  await cardSwitch().click();
  await vi.waitFor(() => expect(look()).toBe("new-year-dusk-light"));
  expect(scene()?.dataset.view).toBe("hero");
  await emulate([{ name: "prefers-color-scheme", value: "dark" }]);
  await vi.waitFor(() => expect(scene()?.dataset.scene).toBe("dusk-dark"));
  expect(look()).toBe("new-year-dusk-dark");

  await card().getByRole("button", { name: "Night Train" }).click();
  await vi.waitFor(() => expect(scene()?.dataset.scene).toBe("night-train-dark"));
  await emulate([{ name: "prefers-color-scheme", value: "light" }]);
  await vi.waitFor(() => expect(scene()?.dataset.scene).toBe("night-train-light"));
  expect(readBrowserClientSettings()?.newYearTheme).toBe("night-train");
  expect(readThemePreference()).toBe(ownTheme);

  // Behind an open chat the scene is there, faded.
  await app.router.navigate({
    to: "/$environmentId/$threadId",
    params: { environmentId: ENVIRONMENT_ID, threadId: THREAD.id },
  });
  await vi.waitFor(() => expect(scene()?.dataset.view).toBe("chat"));

  await cardSwitch().click();
  await vi.waitFor(() => expect(look()).toBe(ownLook));
  expect(scene()).toBeNull();
  expect(document.querySelector("[data-new-year-snow]")).toBeNull();
  expect(root.style.cssText).not.toContain("new-year");
  expect(getComputedStyle(document.body).backgroundColor).toBe(ownBackground);
  expect(readBrowserClientSettings()?.newYearTheme).toBe("off");
  // Turning it off is not closing the card.
  await expect.element(card()).toBeVisible();
});

it("closes the card for good and leaves the theme to Settings", async () => {
  await using app = await openNewThread();
  await cardSwitch().click();
  await vi.waitFor(() => expect(look()).toBe("new-year-dusk-light"));

  await card().getByRole("button", { name: "Hide New Year theme card" }).click();
  await expect.element(card()).not.toBeInTheDocument();
  expect(readBrowserClientSettings()?.newYearCardDismissed).toBe(true);
  expect(document.activeElement?.getAttribute("data-track")).toBe("sidebar.settings");
  expect(look()).toBe("new-year-dusk-light");

  await app.router.navigate({ to: "/settings/appearance" });
  const setting = page.getByRole("combobox", { name: "New Year theme" });
  await expect.element(setting).toHaveTextContent("Dusk");
  await setting.click();
  await userEvent.click(page.getByRole("option", { name: "Night Train" }));
  await vi.waitFor(() => expect(look()).toBe("new-year-night-train-light"));
  await page.getByRole("button", { name: "Reset New Year theme to default" }).click();
  await vi.waitFor(() => expect(look()).not.toContain("new-year"));
  expect(readBrowserClientSettings()?.newYearCardDismissed).toBe(true);
});

it("is one of the themes in Settings, in step with the row and the sidebar card", async () => {
  await using app = await openNewThread();
  await app.router.navigate({ to: "/settings/appearance" });
  const themeCard = (name: string) =>
    page.getByRole("button", { name: new RegExp(`^Use ${name} theme`) });
  const ownHalf = page.getByRole("button", { name: "Use Up.computer light mode" });
  const row = page.getByRole("combobox", { name: "New Year theme" });
  await expect.element(ownHalf).toHaveAttribute("aria-pressed", "true");

  await themeCard("Dusk").click();
  await vi.waitFor(() => expect(look()).toBe("new-year-dusk-light"));
  await expect.element(themeCard("Dusk")).toHaveAttribute("aria-pressed", "true");
  await expect.element(ownHalf).toHaveAttribute("aria-pressed", "false");
  await expect.element(row).toHaveTextContent("Dusk");

  await app.router.navigate({ to: "/draft/$draftId", params: { draftId: DRAFT } });
  await expect.element(cardSwitch()).toBeChecked();
  await card().getByRole("button", { name: "Night Train" }).click();
  await app.router.navigate({ to: "/settings/appearance" });
  await expect.element(themeCard("Night Train")).toHaveAttribute("aria-pressed", "true");
  await expect.element(themeCard("Dusk")).toHaveAttribute("aria-pressed", "false");

  await themeCard("Up.computer").click();
  await vi.waitFor(() => expect(look()).not.toContain("new-year"));
  await expect.element(ownHalf).toHaveAttribute("aria-pressed", "true");
  await expect.element(themeCard("Night Train")).toHaveAttribute("aria-pressed", "false");
  await expect.element(row).toHaveTextContent("Off");
});

it("moves only while it is watched, and never with reduced motion", async () => {
  await using _app = await openNewThread();
  await cardSwitch().click();
  await vi.waitFor(() => expect(scene()?.dataset.motion).toBe("running"));
  const focus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
  window.dispatchEvent(new Event("blur"));
  expect(scene()?.dataset.motion).toBe("paused");
  focus.mockRestore();
  window.dispatchEvent(new Event("focus"));
  expect(scene()?.dataset.motion).toBe("running");

  await emulate([
    { name: "prefers-color-scheme", value: "light" },
    { name: "prefers-reduced-motion", value: "reduce" },
  ]);
  await vi.waitFor(() => expect(scene()?.dataset.motion).toBe("still"));
  // Nothing starts it again: not coming back to the window, a sent message or brushing the snow.
  window.dispatchEvent(new Event("focus"));
  expect(scene()?.dataset.motion).toBe("still");
  const frames = vi.spyOn(window, "requestAnimationFrame");
  noteNewYearSend();
  movePointerOverSnow(composerCard(), 300, "mouse");
  expect(frames).not.toHaveBeenCalled();
  frames.mockRestore();
  expect(scene()?.dataset.motion).toBe("still");
  // Still a whole picture: every layer is loaded and the snow is drawn.
  for (const picture of scene()!.querySelectorAll("img")) {
    expect(picture.naturalWidth).toBeGreaterThan(0);
  }
  const canvas = scene()!.querySelector("canvas")!;
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  expect(data.some((value, index) => index % 4 === 3 && value > 0)).toBe(true);
});

it("lets the mouse brush snow off the composer, which stays as usable, until the snow is back", async () => {
  await using _app = await openNewThread();
  await cardSwitch().click();
  const canvas = () => document.querySelector<HTMLCanvasElement>("[data-new-year-snow] canvas");
  await vi.waitFor(() => expect(canvas()).not.toBeNull());
  /** How much snow is painted above the card's edge, `x` pixels along it. */
  const snowAt = (x: number) => {
    const ratio = canvas()!.width / canvas()!.offsetWidth;
    const { data } = canvas()!
      .getContext("2d")!
      .getImageData(Math.round((x + 20) * ratio), 0, 1, Math.round(22 * ratio));
    return data.reduce((sum, value, index) => (index % 4 === 3 ? sum + value : sum), 0);
  };
  const [here, there] = [snowAt(300), snowAt(500)];
  expect(here).toBeGreaterThan(0);

  movePointerOverSnow(composerCard(), 500, "touch");
  // As over a menu or a dialog that covers the composer.
  movePointerOverSnow(document.body, 500, "mouse");
  // Hovering waits until the card itself, not the snow over it, is what the mouse meets.
  await page.elementLocator(composerCard()).hover({ position: { x: 300, y: 2 } });
  await vi.waitFor(() => expect(snowAt(300)).toBeLessThan(here / 10));
  expect(snowAt(500)).toBe(there);

  const editor = page.getByTestId("composer-editor");
  await editor.click();
  await userEvent.keyboard("Snow day");
  await expect.element(editor).toHaveTextContent("Snow day");

  const now = performance.now.bind(performance);
  const later = vi.spyOn(performance, "now").mockImplementation(() => now() + 90_000);
  try {
    await vi.waitFor(() => expect(snowAt(300)).toBe(here), { timeout: 3000 });
  } finally {
    later.mockRestore();
  }
});

it.each([
  { set: { defaultTheme: "frost", defaultThemeSetAt: "2026-12-28T10:00:00.000Z" }, kept: "off" },
  {
    set: { defaultAppearance: "dark", defaultAppearanceSetAt: "2026-12-28T10:00:00.000Z" },
    kept: "dusk",
  },
])("an agent's $set leaves the New Year theme $kept", async ({ set, kept }) => {
  await using app = await openNewThread(set);
  const ownTheme = readThemePreference();
  installFrost();
  await cardSwitch().click();
  await vi.waitFor(() => expect(readBrowserClientSettings()?.newYearTheme).toBe("dusk"));
  // As at startup, the server's theme can arrive before the saved settings are read.
  app.stopNewYear();
  __resetClientSettingsPersistenceForTests();
  const stopNewYear = startNewYearTheme();
  const stopAdoption = startDefaultThemeAdoption();
  try {
    await ensureClientSettingsHydrated();
    await vi.waitFor(() => {
      expect(readThemePreference()).toBe(kept === "off" ? "frost" : ownTheme);
      expect(root.classList.contains("dark")).toBe(true);
      expect(readBrowserClientSettings()?.newYearTheme).toBe(kept);
      expect(look()).toBe(kept === "off" ? "frost" : "new-year-dusk-dark");
    });
  } finally {
    stopAdoption();
    stopNewYear();
  }
});

it("stays on when a theme is removed, and turns off when one is saved into another", async () => {
  await using app = await openNewThread();
  installFrost();
  setTheme("frost");
  await cardSwitch().click();
  // Frost has no light palette, so the app is dark until it is gone.
  await vi.waitFor(() => expect(look()).toBe("new-year-dusk-dark"));
  await app.router.navigate({ to: "/settings/appearance" });

  await page.getByRole("button", { name: "Remove Frost" }).click();
  await page.getByRole("button", { name: "Remove theme", exact: true }).click();
  await vi.waitFor(() => expect(getThemeDefinition("frost")).toBeNull());
  expect(look()).toBe("new-year-dusk-light");
  expect(readBrowserClientSettings()?.newYearTheme).toBe("dusk");

  installFrost();
  await page.getByRole("button", { name: "Create theme" }).click();
  await page.getByRole("textbox", { name: "Theme name" }).fill("Frost");
  await page.getByRole("button", { name: "Add light palette" }).click();
  await vi.waitFor(() => expect(look()).toBe("frost"));
  expect(getThemeDefinition("frost")?.variants?.light).toBeDefined();
  expect(readBrowserClientSettings()?.newYearTheme).toBe("off");
});
