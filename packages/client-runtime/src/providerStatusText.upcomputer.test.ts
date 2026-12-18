import { describe, expect, it } from "vite-plus/test";

import { providerStatusText } from "./providerStatusText.ts";

describe("providerStatusText", () => {
  it("drops the backticks around commands", () => {
    expect(
      providerStatusText(
        "Muse Code CLI (`muse`) was not found. Install Muse Code and run `muse login` on the computer that runs Up.computer.",
      ),
    ).toBe(
      "Muse Code CLI (muse) was not found. Install Muse Code and run muse login on the computer that runs Up.computer.",
    );
  });

  it("leaves an unpaired backtick alone", () => {
    expect(providerStatusText("Path ends with ` here")).toBe("Path ends with ` here");
  });
});
