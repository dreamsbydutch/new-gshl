"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  Bucket,
  PowerRankingColorMap,
  PowerRankingColorSource,
  PowerRankingPaletteMap,
  TeamPaletteCacheEntry,
  TeamPaletteResult,
  UseTeamColorResult,
} from "@gshl-types";
import { selectDistinctPowerRankingColors } from "@gshl-utils";
import {
  bucketsToPalette,
  derivePalette,
  extractBucketsFromPixels,
  lighten,
  readableText,
} from "@gshl-utils/features/team-color";

export { lighten, readableText };

const colorCache = new Map<string, string>();
const paletteCache = new Map<string, TeamPaletteCacheEntry>();
const distinctColorCache = new Map<string, PowerRankingColorMap>();

function extractRawBuckets(img: HTMLImageElement): Bucket[] | null {
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const w = (canvas.width = img.naturalWidth || img.width);
    const h = (canvas.height = img.naturalHeight || img.height);
    if (w === 0 || h === 0) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    return extractBucketsFromPixels(data);
  } catch {
    return null;
  }
}

/**
 * React hook: extract (and cache) a team logo color palette (primary, secondary, accent, raw unique list).
 */
export function useTeamPalette(logoUrl?: string | null): TeamPaletteResult {
  const [state, setState] = useState<TeamPaletteResult>(() =>
    logoUrl && paletteCache.has(logoUrl)
      ? paletteCache.get(logoUrl)!
      : { primary: null, secondary: null, accent: null, palette: [] },
  );

  useEffect(() => {
    if (!logoUrl) return;
    if (paletteCache.has(logoUrl)) {
      setState(paletteCache.get(logoUrl)!);
      return;
    }
    if (typeof window === "undefined") return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.src = logoUrl;
    img.onload = () => {
      if (cancelled) return;
      const buckets = extractRawBuckets(img);
      if (buckets?.length) {
        const palette = bucketsToPalette(buckets);
        const derived = derivePalette(palette, buckets);
        paletteCache.set(logoUrl, derived);
        if (derived.primary) colorCache.set(logoUrl, derived.primary);
        setState(derived);
      }
    };
    return () => {
      cancelled = true;
    };
  }, [logoUrl]);

  return state;
}

/**
 * React hook returning only the primary extracted team color (wrapper around useTeamPalette).
 */
export function useTeamColor(logoUrl?: string | null): UseTeamColorResult {
  const { primary } = useTeamPalette(logoUrl);
  return { teamColor: primary };
}

const loadTeamPalette = (
  logoUrl: string,
): Promise<TeamPaletteCacheEntry | null> => {
  const cached = paletteCache.get(logoUrl);
  if (cached) return Promise.resolve(cached);
  if (typeof window === "undefined") return Promise.resolve(null);

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.onload = () => {
      const buckets = extractRawBuckets(img);
      if (!buckets?.length) {
        resolve(null);
        return;
      }
      const palette = bucketsToPalette(buckets);
      const derived = derivePalette(palette, buckets);
      paletteCache.set(logoUrl, derived);
      if (derived.primary) colorCache.set(logoUrl, derived.primary);
      resolve(derived);
    };
    img.onerror = () => resolve(null);
    img.src = logoUrl;
  });
};

/**
 * Resolves one logo-representative chart color per team, preferring alternate
 * logo colors when primary colors would be difficult to distinguish.
 */
export function useDistinctTeamColors(
  sources: PowerRankingColorSource[],
): PowerRankingColorMap {
  const sourceKey = sources
    .map(
      (source) =>
        `${source.teamId}:${source.logoUrl ?? ""}:${source.fallbackColor}`,
    )
    .join("|");
  const fallbackColors = useMemo(
    () =>
      distinctColorCache.get(sourceKey) ??
      selectDistinctPowerRankingColors(sources, {}),
    [sourceKey, sources],
  );
  const [colors, setColors] = useState<PowerRankingColorMap>(fallbackColors);

  useEffect(() => {
    let cancelled = false;
    const cached = distinctColorCache.get(sourceKey);
    if (cached) {
      setColors(cached);
      return;
    }

    void Promise.all(
      sources.map(async (source) => {
        if (!source.logoUrl) return [source.teamId, [] as string[]] as const;
        const palette = await loadTeamPalette(source.logoUrl);
        const candidates = palette
          ? [
              palette.primary,
              palette.secondary,
              palette.accent,
              ...palette.palette,
            ].filter((color): color is string => Boolean(color))
          : [];
        return [source.teamId, candidates] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      const palettes: PowerRankingPaletteMap = {};
      for (const [teamId, candidates] of entries) {
        palettes[teamId] = candidates;
      }
      const resolved = selectDistinctPowerRankingColors(sources, palettes);
      distinctColorCache.set(sourceKey, resolved);
      setColors(resolved);
    });

    return () => {
      cancelled = true;
    };
  }, [sourceKey, sources]);

  return colors;
}
