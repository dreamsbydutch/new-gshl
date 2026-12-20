import type { Bucket, TeamPaletteCacheEntry } from "@gshl-types";

/**
 * Quantize 8-bit RGB components into a compact 15-bit bucket key (5 bits per channel)
 * to reduce the color space for frequency analysis.
 */
export function quantizeKey(r: number, g: number, b: number): number {
  return ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
}

/**
 * Approximate saturation using (max - min) / max for filtering low-chroma colors.
 */
export function computeSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

/**
 * Sample an RGBA pixel buffer into quantized color buckets with running averages.
 */
export function extractBucketsFromPixels(
  data: Uint8ClampedArray,
): Bucket[] | null {
  const totalPixels = data.length / 4;
  const TARGET_SAMPLES = 8000;
  const stride = Math.max(1, Math.floor(totalPixels / TARGET_SAMPLES));
  const bucketMap = new Map<number, Bucket>();

  for (let p = 0; p < totalPixels; p += stride) {
    const i = p * 4;
    if (i + 3 >= data.length) break;
    const a = data[i + 3] ?? 0;
    if (a < 180) continue;
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    const brightness = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const sat = computeSaturation(r, g, b);
    const key = quantizeKey(r, g, b);
    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = {
        count: 0,
        r: 0,
        g: 0,
        b: 0,
        avgR: 0,
        avgG: 0,
        avgB: 0,
        saturation: 0,
        brightness: 0,
      };
      bucketMap.set(key, bucket);
    }
    bucket.count++;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    bucket.avgR = bucket.r / bucket.count;
    bucket.avgG = bucket.g / bucket.count;
    bucket.avgB = bucket.b / bucket.count;
    bucket.saturation = sat;
    bucket.brightness = brightness;
  }

  return bucketMap.size === 0 ? null : Array.from(bucketMap.values());
}

/**
 * Rank buckets by frequency, then saturation, then closeness to mid brightness.
 */
export function rankBuckets(buckets: Bucket[]): Bucket[] {
  return buckets.slice().sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (b.saturation !== a.saturation) return b.saturation - a.saturation;
    const aDist = Math.abs(a.brightness - 128);
    const bDist = Math.abs(b.brightness - 128);
    return aDist - bDist;
  });
}

/**
 * Convert ranked buckets into a unique hex color palette (highest importance first).
 */
export function bucketsToPalette(buckets: Bucket[]): string[] {
  const ranked = rankBuckets(buckets);
  const colors = ranked.map(
    (bkt) =>
      "#" +
      [bkt.avgR, bkt.avgG, bkt.avgB]
        .map((v) => Math.round(v).toString(16).padStart(2, "0"))
        .join(""),
  );
  const uniq: string[] = [];
  for (const c of colors) if (!uniq.includes(c)) uniq.push(c);
  return uniq;
}

/**
 * Choose a primary color from a derived palette using bucket saturation & brightness heuristics.
 */
export function choosePrimary(
  palette: string[],
  buckets: Bucket[],
): string | null {
  if (!palette.length) return null;
  const byHex = new Map(
    buckets.map(
      (b) =>
        [
          "#" +
            [b.avgR, b.avgG, b.avgB]
              .map((v) => Math.round(v).toString(16).padStart(2, "0"))
              .join(""),
          b,
        ] as const,
    ),
  );
  const candidate = palette.find((hex) => {
    const bucket = byHex.get(hex);
    return (
      bucket &&
      bucket.saturation > 0.15 &&
      bucket.brightness > 25 &&
      bucket.brightness < 230
    );
  });
  return candidate ?? palette[0] ?? null;
}

/**
 * Euclidean distance in RGB space between two hex colors (#RRGGBB).
 */
export function colorDistance(c1: string, c2: string): number {
  function toRGB(c: string): [number, number, number] {
    const h = c.startsWith("#") ? c.slice(1) : c;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return [
      Number.isFinite(r) ? r : 0,
      Number.isFinite(g) ? g : 0,
      Number.isFinite(b) ? b : 0,
    ];
  }
  const [r1, g1, b1] = toRGB(c1);
  const [r2, g2, b2] = toRGB(c2);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

/**
 * Derive primary, secondary, and accent colors from a base palette.
 */
export function derivePalette(
  palette: string[],
  buckets: Bucket[],
): TeamPaletteCacheEntry {
  const primary = choosePrimary(palette, buckets);
  let secondary: string | null = null;
  let accent: string | null = null;
  for (const c of palette) {
    if (!primary) break;
    if (!secondary && c !== primary && colorDistance(primary, c) > 40) {
      secondary = c;
      continue;
    }
    if (
      secondary &&
      !accent &&
      c !== primary &&
      c !== secondary &&
      colorDistance(secondary, c) > 40
    ) {
      accent = c;
      break;
    }
  }
  const adjust = (hex: string, factor: number) => {
    const h = hex.startsWith("#") ? hex.slice(1) : hex;
    const n = parseInt(h, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    const lerp = (v: number) =>
      Math.min(
        255,
        Math.max(
          0,
          Math.round(v + (factor > 0 ? (255 - v) * factor : v * factor)),
        ),
      );
    return (
      "#" +
      [lerp(r), lerp(g), lerp(b)]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("")
    );
  };
  if (!secondary && primary) secondary = adjust(primary, 0.35);
  if (!accent && primary) accent = adjust(primary, -0.35);
  return { primary, secondary, accent, palette };
}

/**
 * Lighten a hex color toward white by an amount 0-1.
 */
export function lighten(hex: string, amt = 0.7): string {
  if (!/^#?[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const h = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = parseInt(h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lr = Math.round(r + (255 - r) * amt);
  const lg = Math.round(g + (255 - g) * amt);
  const lb = Math.round(b + (255 - b) * amt);
  return (
    "#" + [lr, lg, lb].map((v) => v.toString(16).padStart(2, "0")).join("")
  );
}

/**
 * Pick an accessible text color (dark slate vs white) for a given background hex.
 */
export function readableText(hex: string): string {
  if (!/^#?[0-9a-fA-F]{6}$/.test(hex)) return "#1e293b";
  const h = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = parseInt(h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 155 ? "#1e293b" : "#ffffff";
}
