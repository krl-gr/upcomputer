import { describe, expect, it } from "@effect/vitest";

import { countryOfTimeZone } from "./country.ts";

describe("countryOfTimeZone", () => {
  it.each([
    ["Asia/Tbilisi", "GE"],
    ["America/New_York", "US"],
    ["US/Pacific", "US"],
    ["Asia/Kolkata", "IN"],
    ["Europe/Kyiv", "UA"],
    // These zones also belong to retired country codes: DD, SU, YU and FX.
    ["Europe/Berlin", "DE"],
    ["Europe/Moscow", "RU"],
    ["Europe/Belgrade", "RS"],
    ["Europe/Paris", "FR"],
  ])("%s is in %s", (timeZone, country) => {
    expect(countryOfTimeZone(timeZone)).toBe(country);
  });

  it.each(["UTC", "Etc/GMT+3", "Not/AZone", undefined])("%s names no country", (timeZone) => {
    expect(countryOfTimeZone(timeZone)).toBeUndefined();
  });
});
