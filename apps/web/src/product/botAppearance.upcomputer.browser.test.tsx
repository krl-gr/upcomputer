import "~/index.css";

import {
  botAccessory,
  withBotAccessory,
  type BotAccessory,
  type BotAppearance,
} from "@t3tools/tasks-contracts/v1";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { BotAppearanceSection } from "../../../../packages/tasks-web/src/bots/BotAppearanceSection.tsx";
import { render } from "../../test/render";

async function openPicker(accessory: BotAccessory) {
  const onChange = vi.fn();
  function Page() {
    const [appearance, setAppearance] = useState<BotAppearance>(
      withBotAccessory({ shape: "capsule", color: "blue" }, accessory),
    );
    return (
      <BotAppearanceSection
        appearance={appearance}
        state="idle"
        disabled={false}
        onAppearanceChange={(next) => {
          onChange(botAccessory(next));
          setAppearance(next);
        }}
      >
        Scout
      </BotAppearanceSection>
    );
  }
  const screen = await render(<Page />);
  const button = (name: string) => screen.getByRole("button", { name, exact: true });
  const pressed = (name: string) =>
    expect.element(button(name)).toHaveAttribute("aria-pressed", "true");
  return {
    onChange,
    button,
    pressed,
    randomize: async (roll: number) => {
      using _random = vi.spyOn(Math, "random").mockReturnValue(roll);
      await userEvent.click(button("Randomize appearance"));
    },
    [Symbol.asyncDispose]: () => screen[Symbol.asyncDispose](),
  };
}

const HERE = "Winter, current accessory is here";

it("opens on the worn accessory's group, and a tab only changes what is shown", async () => {
  await using picker = await openPicker("elf");
  await picker.pressed("Winter");
  await picker.pressed("Elf");

  await userEvent.click(picker.button("Classic"));
  await picker.pressed("Classic");
  await expect.element(picker.button(HERE)).toBeVisible();
  await expect.element(picker.button("Wizard")).toBeVisible();
  expect(picker.onChange).not.toHaveBeenCalled();

  await userEvent.click(picker.button("Wizard"));
  expect(picker.onChange.mock.calls).toEqual([["wizard"]]);
  await expect.element(picker.button("Winter")).toBeVisible();
});

it("None keeps the open group, and the dice opens the group it lands in", async () => {
  await using picker = await openPicker("beanie-red");
  await userEvent.click(picker.button("None"));
  await picker.pressed("None");
  await picker.pressed("Winter");

  // The first accessory is none: the group stays. The next is a Classic one, the last a Winter one.
  await picker.randomize(0);
  await picker.pressed("Winter");
  await picker.randomize(0.03);
  await picker.pressed("Classic");
  await picker.pressed("Bow tie");
  await picker.randomize(0.999);
  await picker.pressed("Winter");
  await picker.pressed("Cocoa");
});

it("a bot that wears nothing opens on Classic", async () => {
  await using picker = await openPicker("none");
  await picker.pressed("Classic");
  await picker.pressed("None");
});
