import "~/index.css";

import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type * as Context from "effect/Context";
import { expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

// Loaded here so its first transform stays out of a test's timeout.
import "~/components/ChatView";
import { readBrowserClientSettings } from "~/clientPersistenceStorage";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { readThemePreference } from "~/hooks/useTheme";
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

const emulate = (features: ReadonlyArray<{ readonly name: string; readonly value: string }>) =>
  cdp().send("Emulation.setEmulatedMedia", { features: [...features] });

/** The whole app on a new thread, with the New Year service that `appInit` starts. */
async function openNewThread() {
  await page.viewport(1280, 860);
  await emulate([{ name: "prefers-color-scheme", value: "light" }]);
  const environment = installFakeEnvironment([THREAD]);
  useComposerDraftStore
    .getState()
    .setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, PROJECT_ID), DRAFT);
  const app = await openApp(`/draft/${DRAFT}`);
  const stop = startNewYearTheme();
  await expect.element(card()).toBeVisible();
  return {
    router: app.router,
    [Symbol.asyncDispose]: async () => {
      stop();
      await app[Symbol.asyncDispose]();
      environment[Symbol.dispose]();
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
  // Neither coming back to the window nor a sent message starts the loop again.
  window.dispatchEvent(new Event("focus"));
  expect(scene()?.dataset.motion).toBe("still");
  const frames = vi.spyOn(window, "requestAnimationFrame");
  noteNewYearSend();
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
