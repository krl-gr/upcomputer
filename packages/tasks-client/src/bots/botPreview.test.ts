import { expect, it } from "vite-plus/test";

import { botPreviewText } from "./botPreview.ts";

it.each([
  ["## Done\n\nAll **12** tests _pass_.", "Done All 12 tests pass."],
  ["- [x] Ship it\n- Tell `ops`\n> quoted", "Ship it Tell ops quoted"],
  ["See [the plan](https://example.com/a_b) and ![chart](x.png)", "See the plan and chart"],
  ["Saved [the plan](a.md) as [a picture](/Users/me/long-pa", "Saved the plan as a picture"],
  ["```ts\nconst a = 1;\n```\nThat's it", "const a = 1; That's it"],
  ["| Name | Runs |\n| --- | ---: |\n| Ada | 3 |", "Name Runs Ada 3"],
  // Names and maths keep their marks.
  ["Set snake_case_name to 2 * 3 * 4", "Set snake_case_name to 2 * 3 * 4"],
  ["1. First\n2. Second", "1. First 2. Second"],
  [" \n", ""],
])("previews %j as one plain line", (markdown, line) => {
  expect(botPreviewText(markdown)).toBe(line);
});
