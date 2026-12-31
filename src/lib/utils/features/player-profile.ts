/** Missing records must remain distinct from a recorded zero. */
export function formatPlayerProfileStat(value: unknown, precision = 0): string {
  if (typeof value !== "number" && typeof value !== "string") return "—";
  if (typeof value === "string" && !value.trim()) return "—";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric.toFixed(precision) : "—";
}

export function formatPlayerHeight(
  inches: number | null | undefined,
): string | null {
  if (inches == null || !Number.isFinite(inches) || inches <= 0) return null;
  const rounded = Math.round(inches);
  return `${Math.floor(rounded / 12)}' ${rounded % 12}"`;
}

/** Fractional years, calculated from UTC dates without a database read. */
export function playerAge(
  birthDate: string | null | undefined,
  now: number,
): string | null {
  if (!birthDate) return null;
  const birth = Date.parse(`${birthDate}T00:00:00Z`);
  if (!Number.isFinite(birth) || !Number.isFinite(now) || birth > now)
    return null;
  return ((now - birth) / (365.2425 * 86400000)).toFixed(1);
}

const canadianRegions: Record<string, string> = {
  Alberta: "AB",
  "British Columbia": "BC",
  Manitoba: "MB",
  "New Brunswick": "NB",
  "Newfoundland and Labrador": "NL",
  "Northwest Territories": "NT",
  "Nova Scotia": "NS",
  Nunavut: "NU",
  Ontario: "ON",
  "Prince Edward Island": "PE",
  Quebec: "QC",
  Saskatchewan: "SK",
  Yukon: "YT",
};

export function playerBirthplace(
  city?: string | null,
  region?: string | null,
): string | null {
  const compactRegion = region ? (canadianRegions[region] ?? region) : null;
  return [city, compactRegion].filter(Boolean).join(", ") || null;
}

/** NHL country codes are three-letter codes; flags use ISO two-letter codes. */
const countryCodes: Record<string, string> = {
  CAN: "ca",
  USA: "us",
  SWE: "se",
  FIN: "fi",
  RUS: "ru",
  CZE: "cz",
  CZECH: "cz",
  SVK: "sk",
  CHE: "ch",
  SUI: "ch",
  DEU: "de",
  GER: "de",
  DNK: "dk",
  DEN: "dk",
  NOR: "no",
  AUT: "at",
  LVA: "lv",
  LAT: "lv",
  BLR: "by",
  KAZ: "kz",
  SVN: "si",
  SLO: "si",
  FRA: "fr",
  GBR: "gb",
  UKR: "ua",
  AUS: "au",
  NLD: "nl",
  NED: "nl",
  POL: "pl",
  ITA: "it",
  JPN: "jp",
  CHN: "cn",
  KOR: "kr",
  LTU: "lt",
  EST: "ee",
  HRV: "hr",
  CRO: "hr",
  HUN: "hu",
  ROU: "ro",
  SRB: "rs",
  BEL: "be",
  ZAF: "za",
  BRA: "br",
  BHS: "bs",
  JAM: "jm",
  NGA: "ng",
  TZA: "tz",
  BRN: "bn",
  PRY: "py",
  BGR: "bg",
  BUL: "bg",
  DDR: "dd",
  YUG: "yu",
};

// Local 40px flags from FlagCDN. Historical flags from Wikimedia Commons
// (Flag_of_East_Germany.svg and Flag_of_Yugoslavia_(1946-1992).svg).
const regions = new Intl.DisplayNames(["en"], { type: "region" });
const historical: Record<string, string> = {
  dd: "East Germany",
  yu: "Yugoslavia",
};
const flagCodes = new Map(Object.entries(countryCodes));
flagCodes.set("GREAT BRITAIN", "gb");
for (const code of new Set(Object.values(countryCodes))) {
  const iso = code.toUpperCase();
  flagCodes.set(iso, code);
  const name = historical[code] ?? regions.of(iso);
  if (name) flagCodes.set(name.toUpperCase(), code);
}

export function playerCountryFlag(
  country?: string | null,
): { src: string; name: string } | null {
  const key = country?.trim().toUpperCase();
  const code = key && flagCodes.get(key);
  if (!code) return null;
  return {
    src: `/flags/${code}.png`,
    name: historical[code] ?? regions.of(code.toUpperCase()) ?? key,
  };
}

/** NHL's current portrait follows the player across seasons and team changes. */
export function playerHeadshotUrl(
  nhlApiId: string | null | undefined,
): string | null {
  return nhlApiId && /^\d+$/.test(nhlApiId)
    ? `https://assets.nhle.com/mugs/nhl/latest/${nhlApiId}.png`
    : null;
}
