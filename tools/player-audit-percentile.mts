export function midrank(sorted: readonly number[], x: number) {
  function bound(inclusive: boolean) {
    let l = 0,
      h = sorted.length;
    while (l < h) {
      const m = (l + h) >>> 1;
      if (sorted[m]! < x || (inclusive && sorted[m] === x)) l = m + 1;
      else h = m;
    }
    return l;
  }
  if (!sorted.length) throw Error("Empty reference");
  return (bound(false) + bound(true)) / (2 * sorted.length);
}
