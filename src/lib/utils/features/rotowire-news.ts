import { playerNameKey } from "../domain/player-name";

export type RotowireNewsItem = {
  sourceId: string;
  nameKey: string;
  headline: string;
  url: string;
  publishedAt: number;
};

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decode(value: string): string {
  return value
    .replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, "$1")
    .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|([a-z]+));/gi, (...match) => {
      const [raw, decimal, hex, name] = match as (string | undefined)[];
      if (name) return entities[name.toLowerCase()] ?? raw!;
      const code = decimal ? Number(decimal) : parseInt(hex!, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : raw!;
    })
    .trim();
}

function rotowireUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "www.rotowire.com")
      return null;
    // The feed emits a doubled slash after the host.
    url.pathname = url.pathname.replace(/\/{2,}/g, "/");
    return url.toString();
  } catch {
    return null;
  }
}

/** Reads "Player Name: Headline" items; skips items missing a usable field. */
export function parseRotowireNews(xml: string): RotowireNewsItem[] {
  if (!/<rss[\s>]/.test(xml)) throw new Error("RotoWire feed is not RSS");
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap((match) => {
    const field = (tag: string) =>
      decode(
        new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(
          match[1]!,
        )?.[1] ?? "",
      );
    const title = field("title");
    const colon = title.indexOf(":");
    const nameKey = colon > 0 ? playerNameKey(title.slice(0, colon)) : "";
    const headline = title.slice(colon + 1).trim();
    const sourceId = field("guid");
    const url = rotowireUrl(field("link"));
    const publishedAt = Date.parse(field("pubDate"));
    return nameKey &&
      headline &&
      sourceId &&
      url &&
      Number.isFinite(publishedAt)
      ? [{ sourceId, nameKey, headline, url, publishedAt }]
      : [];
  });
}
