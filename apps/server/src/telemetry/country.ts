/** Node 22 has the list only as the older `timeZones` property. */
type ZonedLocale = Omit<Intl.Locale, "getTimeZones"> & {
  readonly getTimeZones?: () => ReadonlyArray<string> | undefined;
  readonly timeZones?: ReadonlyArray<string>;
};

const LETTERS = Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index));

/**
 * The two-letter country of a time zone, or undefined for one that names no country, such as UTC.
 * Only this code is sent, never the zone, which can name a city.
 */
export function countryOfTimeZone(timeZone: string | undefined): string | undefined {
  if (timeZone === undefined) return undefined;
  try {
    const zone = new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone;
    for (const first of LETTERS) {
      for (const second of LETTERS) {
        const locale: ZonedLocale = new Intl.Locale(`und-${first}${second}`);
        // Retired codes keep their zones, and Intl does not replace the Soviet Union's.
        if (locale.region !== `${first}${second}` || locale.region === "SU") continue;
        const zones = locale.getTimeZones?.() ?? locale.timeZones;
        if (zones?.includes(zone)) return locale.region;
      }
    }
  } catch {
    // An unknown zone has no country.
  }
  return undefined;
}

/**
 * PostHog fills `$ip` from the request unless the event carries a non-empty one, and looks a city
 * up from it. The loopback address and `$geoip_disable` stop both, whatever the project's settings.
 */
export const WITHOUT_PLACE = { $ip: "127.0.0.1", $geoip_disable: true } as const;

/** Reports read the country from PostHog's own property, so ours goes there. */
export const countryOnlyProperties = () => {
  const country = countryOfTimeZone(new Intl.DateTimeFormat().resolvedOptions().timeZone);
  return { ...WITHOUT_PLACE, ...(country === undefined ? {} : { $geoip_country_code: country }) };
};
