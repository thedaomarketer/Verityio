/**
 * Sensible regional defaults for a new account, worked out in the browser
 * from what the device already says about where its owner is: the language
 * tags it prefers (e.g. "en-GB", "pt-BR") and its time zone. Everything here
 * is a starting point the user can change in Settings; nothing is guessed
 * from an IP address.
 */

/** Currency used in each country (ISO 3166-1 alpha-2 -> ISO 4217). */
const COUNTRY_CURRENCY: Record<string, string> = {
  US: "USD", CA: "CAD", MX: "MXN", BR: "BRL", AR: "ARS", CL: "CLP", CO: "COP", PE: "PEN",
  GB: "GBP", IE: "EUR", FR: "EUR", DE: "EUR", ES: "EUR", IT: "EUR", PT: "EUR", NL: "EUR",
  BE: "EUR", AT: "EUR", FI: "EUR", GR: "EUR", LU: "EUR", SK: "EUR", SI: "EUR", EE: "EUR",
  LV: "EUR", LT: "EUR", MT: "EUR", CY: "EUR", HR: "EUR", CH: "CHF", SE: "SEK", NO: "NOK",
  DK: "DKK", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", BG: "BGN", TR: "TRY", UA: "UAH",
  AU: "AUD", NZ: "NZD", JP: "JPY", CN: "CNY", HK: "HKD", TW: "TWD", KR: "KRW", SG: "SGD",
  MY: "MYR", TH: "THB", VN: "VND", ID: "IDR", PH: "PHP", IN: "INR", PK: "PKR", BD: "BDT",
  LK: "LKR", NP: "NPR", AE: "AED", SA: "SAR", QA: "QAR", KW: "KWD", IL: "ILS", EG: "EGP",
  ZA: "ZAR", NG: "NGN", KE: "KES", GH: "GHS", MA: "MAD", JM: "JMD", TT: "TTD", DO: "DOP",
};

/** Countries whose calendars usually start the week on Sunday; most of the world starts on Monday. */
const SUNDAY_FIRST = new Set([
  "US", "CA", "MX", "BR", "AR", "CO", "PE", "JP", "KR", "TW", "HK", "PH", "IN", "PK", "IL",
  "SA", "AE", "QA", "KW", "EG", "ZA", "KE", "JM", "TT", "DO", "TH", "ID",
]);

/** Time zones that pin down a country when the language tag doesn't name one (e.g. plain "en"). */
const ZONE_COUNTRY: Record<string, string> = {
  "America/Toronto": "CA", "America/Vancouver": "CA", "America/Edmonton": "CA", "America/Winnipeg": "CA",
  "America/Halifax": "CA", "America/St_Johns": "CA", "America/Regina": "CA", "America/New_York": "US",
  "America/Chicago": "US", "America/Denver": "US", "America/Los_Angeles": "US", "America/Phoenix": "US",
  "America/Anchorage": "US", "Pacific/Honolulu": "US", "America/Mexico_City": "MX", "America/Sao_Paulo": "BR",
  "America/Argentina/Buenos_Aires": "AR", "America/Bogota": "CO", "America/Lima": "PE", "America/Santiago": "CL",
  "America/Jamaica": "JM", "Europe/London": "GB", "Europe/Dublin": "IE", "Europe/Paris": "FR",
  "Europe/Berlin": "DE", "Europe/Madrid": "ES", "Europe/Rome": "IT", "Europe/Lisbon": "PT",
  "Europe/Amsterdam": "NL", "Europe/Brussels": "BE", "Europe/Zurich": "CH", "Europe/Stockholm": "SE",
  "Europe/Oslo": "NO", "Europe/Copenhagen": "DK", "Europe/Warsaw": "PL", "Europe/Istanbul": "TR",
  "Australia/Sydney": "AU", "Australia/Melbourne": "AU", "Australia/Brisbane": "AU", "Australia/Perth": "AU",
  "Pacific/Auckland": "NZ", "Asia/Tokyo": "JP", "Asia/Shanghai": "CN", "Asia/Hong_Kong": "HK",
  "Asia/Seoul": "KR", "Asia/Singapore": "SG", "Asia/Manila": "PH", "Asia/Kolkata": "IN",
  "Asia/Karachi": "PK", "Asia/Dubai": "AE", "Asia/Jerusalem": "IL", "Africa/Johannesburg": "ZA",
  "Africa/Lagos": "NG", "Africa/Nairobi": "KE", "Africa/Cairo": "EG",
};

export interface RegionalDefaults {
  /** ISO 3166-1 alpha-2, or null when nothing on the device names a country. */
  country: string | null;
  currency: string;
  /** JS Date convention: 0 = Sunday, 1 = Monday. */
  weekStartsOn: number;
}

/** The region subtag of a BCP 47 language tag ("en-GB" -> "GB"), if it has one. */
export function regionOf(languageTag: string): string | null {
  try {
    const region = new Intl.Locale(languageTag).region;
    return region && /^[A-Z]{2}$/.test(region) ? region : null;
  } catch {
    return null;
  }
}

export function regionalDefaults(languages: readonly string[], timeZone: string | null): RegionalDefaults {
  // The time zone says where the device is; a language tag can say where its
  // owner is from. Prefer the zone when it names a country we know.
  const country =
    (timeZone ? ZONE_COUNTRY[timeZone] : undefined) ??
    languages.map(regionOf).find((region): region is string => region !== null) ??
    null;
  return {
    country,
    currency: (country && COUNTRY_CURRENCY[country]) || "USD",
    weekStartsOn: country && SUNDAY_FIRST.has(country) ? 0 : 1,
  };
}

/**
 * The full locale used to format dates, times and numbers: the device's own
 * tag when it's in the app's UI language (so a British English user sees
 * 24-hour times and day/month dates), otherwise the UI language's default.
 */
export function formattingLocale(uiLanguage: string, deviceTag: string | null | undefined, fallback: string): string {
  if (!deviceTag) return fallback;
  try {
    const [canonical] = Intl.getCanonicalLocales(deviceTag);
    return canonical && new Intl.Locale(canonical).language === uiLanguage ? canonical : fallback;
  } catch {
    return fallback;
  }
}
