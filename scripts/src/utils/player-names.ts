import { toText } from "./data";

type NamedPlayer = {
  id?: unknown;
  fullName?: unknown;
  firstName?: unknown;
  lastName?: unknown;
};
type NameFamilies = readonly (readonly string[])[];

const FIRST_NAME_FAMILIES: NameFamilies = [
  ["alexei", "alexey"],
  ["ben", "benjamin"],
  ["cam", "cameron"],
  ["dan", "daniel"],
  ["egor", "yegor"],
  ["fedor", "fyodor"],
  ["jake", "jacob"],
  ["joe", "joseph"],
  ["josh", "joshua"],
  ["matt", "mathew", "matthew", "matty"],
  ["sam", "samuel"],
  ["will", "william"],
  ["zach", "zachary", "zack"],
];

const FULL_NAME_FAMILIES: NameFamilies = [
  ["Michael Anderson", "Mikey Anderson"],
  ["Nicholas Merkley", "Nick Merkley"],
  ["Gabriel Perreault", "Gabe Perreault"],
  ["Danil But", "Daniil But"],
  ["Danil Tarasov", "Daniil Tarasov"],
];

const NAME_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);

/** Players listed as both forwards and defencemen depending on the source. */
const POSITIONALLY_DYNAMIC_PLAYER_NAMES = new Set([
  "kurtismacdermid",
  "brentburns",
]);

export function cleanWhitespace(value: unknown): string {
  return toText(value).replace(/\s+/g, " ").trim();
}

const withoutAccents = (value: unknown) =>
  cleanWhitespace(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Lowercase letters only, for comparing names across sources. */
export function normalizeName(value: unknown): string {
  return withoutAccents(value).replace(/[^a-z]/g, "");
}

function nameTokens(value: unknown): string[] {
  const tokens = withoutAccents(value)
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  while (NAME_SUFFIXES.has(tokens.at(-1) ?? "")) tokens.pop();
  return tokens;
}

/** First and last name without accents, punctuation or a suffix. */
export function getComparableNameParts(value: unknown) {
  const tokens = nameTokens(value);
  return { first: tokens[0] ?? "", last: tokens.at(-1) ?? "" };
}

export function isPositionallyDynamicPlayerName(value: unknown): boolean {
  return POSITIONALLY_DYNAMIC_PLAYER_NAMES.has(normalizeName(value));
}

export function buildPlayerFullName(player: NamedPlayer): string {
  return (
    cleanWhitespace(player.fullName) ||
    cleanWhitespace(`${toText(player.firstName)} ${toText(player.lastName)}`)
  );
}

function aliasMap(families: NameFamilies) {
  const aliases = new Map<string, Set<string>>();
  for (const family of families) {
    const names = family.map(normalizeName);
    for (const name of names) {
      const known = aliases.get(name) ?? new Set<string>();
      for (const sibling of names) known.add(sibling);
      aliases.set(name, known);
    }
  }
  return (name: string) => [...new Set([name, ...(aliases.get(name) ?? [])])];
}

function isNamePrefixMatch(left: string, right: string): boolean {
  return (
    (left.length >= 3 || right.length >= 3) &&
    (left.startsWith(right) || right.startsWith(left))
  );
}

/** Name matching with the shared aliases, plus any a source needs itself. */
export function createPlayerNameMatcher(extraFirstNames: NameFamilies = []) {
  const firstNames = aliasMap([...FIRST_NAME_FAMILIES, ...extraFirstNames]);
  const fullNames = aliasMap(FULL_NAME_FAMILIES);

  function buildNameKeys(value: unknown): string[] {
    const raw = cleanWhitespace(value);
    if (!raw) return [];
    const tokens = nameTokens(raw);
    const { first, last } = getComparableNameParts(raw);
    return [
      ...new Set([
        normalizeName(raw),
        tokens.join(""),
        ...(first && last ? firstNames(first).map((name) => name + last) : []),
        ...fullNames(normalizeName(raw)),
      ]),
    ].filter(Boolean);
  }

  function areFirstNamesCompatible(left: string, right: string): boolean {
    if (!left || !right) return false;
    if (left === right || isNamePrefixMatch(left, right)) return true;
    const aliases = firstNames(right);
    return firstNames(left).some((name) => aliases.includes(name));
  }

  function areFullNamesCompatible(left: unknown, right: unknown): boolean {
    const leftName = normalizeName(left);
    const rightName = normalizeName(right);
    if (!leftName || !rightName) return false;
    const aliases = fullNames(rightName);
    return fullNames(leftName).some((name) => aliases.includes(name));
  }

  function buildPlayersByName<T extends NamedPlayer>(
    players: readonly T[],
  ): Map<string, T[]> {
    const index = new Map<string, T[]>();
    for (const player of players) {
      for (const key of buildNameKeys(buildPlayerFullName(player))) {
        const existing = index.get(key) ?? [];
        if (!existing.some((entry) => entry.id === player.id)) {
          existing.push(player);
          index.set(key, existing);
        }
      }
    }
    return index;
  }

  return {
    buildNameKeys,
    areFirstNamesCompatible,
    areFullNamesCompatible,
    buildPlayersByName,
  };
}
