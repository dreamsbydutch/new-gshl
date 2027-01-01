import { load } from "cheerio";

export function normalizeYahooLineupPosition(value: string): string {
  let normalized = String(value).trim();
  if (!normalized) return "";

  normalized = normalized
    .replace(/&nbsp;/gi, " ")
    .replace(/&#160;/gi, " ")
    .replace(/&#43;/gi, "+")
    .replace(/&#x2b;/gi, "+")
    .replace(/&plus;/gi, "+")
    .replace(/\s+/g, " ")
    .replace(/[^A-Za-z0-9+]/g, "")
    .trim();

  const upper = normalized.toUpperCase();
  if (upper === "C") return "C";
  if (upper === "LW") return "LW";
  if (upper === "RW") return "RW";
  if (upper === "UTIL" || upper === "U") return "Util";
  if (upper === "G") return "G";
  if (upper === "D") return "D";
  if (upper === "IR" || upper === "IL") return "IR";
  if (
    upper === "IR+" ||
    upper === "IRPLUS" ||
    upper === "IL+" ||
    upper === "ILPLUS"
  ) {
    return "IR+";
  }
  if (upper === "BN" || upper === "BENCH") return "BN";

  return "";
}

export function extractYahooLineupSlotFromCell(html: string): string {
  if (!html) return "";

  const $ = load(`<root>${html}</root>`);
  const selectedOption = $("option[selected]").first();
  const selectedText = normalizeYahooLineupPosition(selectedOption.text());
  if (selectedText) return selectedText;

  const selectedValue = normalizeYahooLineupPosition(
    selectedOption.attr("value") ?? "",
  );
  if (selectedValue) return selectedValue;

  const root = $("root");
  const attrSources = [
    "title",
    "aria-label",
    "data-pos",
    "data-position",
    "data-ys-pos",
  ];
  for (const attrName of attrSources) {
    const attrMatch = normalizeYahooLineupPosition(
      root.find(`[${attrName}]`).attr(attrName) ?? "",
    );
    if (attrMatch) return attrMatch;
  }

  root.find("script,style,select").remove();
  const visibleText = root.text();
  const directPos = normalizeYahooLineupPosition(visibleText);
  if (directPos) return directPos;

  const tokenMatch = /\b(IR\+|IL\+|Util|BN|IR|IL|LW|RW|C|D|G)\b/i.exec(
    visibleText,
  );
  return tokenMatch ? normalizeYahooLineupPosition(tokenMatch[1] ?? "") : "";
}
