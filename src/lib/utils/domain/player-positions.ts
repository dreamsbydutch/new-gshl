export type PositionedPlayer = {
  nhlPos?: readonly string[] | string | null;
  defenseSides?: readonly string[] | null;
};

/**
 * Positions to show people. D becomes LD, RD, LD/RD or RD/LD, main side first.
 * Never use this for roster slots or eligibility: those only know D.
 */
export function displayPositions(player: PositionedPlayer): string[] {
  const positions =
    typeof player.nhlPos === "string"
      ? [player.nhlPos]
      : [...(player.nhlPos ?? [])];
  const sides = player.defenseSides;
  return sides?.length
    ? positions.map((p) => (p === "D" ? sides.join("/") : p))
    : positions;
}
