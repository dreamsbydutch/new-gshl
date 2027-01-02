/**
 * Compare a supplied secret without returning early at the first difference,
 * so response times do not reveal how much of a guess was right. A missing
 * configured secret never matches.
 */
export function matchesSecret(
  supplied: string | null | undefined,
  expected: string | null | undefined,
): boolean {
  if (!expected || !supplied) return false;
  let difference = supplied.length ^ expected.length;
  for (let index = 0; index < supplied.length; index++)
    difference |=
      supplied.charCodeAt(index) ^ expected.charCodeAt(index % expected.length);
  return difference === 0;
}
