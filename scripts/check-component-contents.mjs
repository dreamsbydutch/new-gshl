/** Files whose props still need to move to src/lib/types. Do not add to it. */
const INLINE_PROPS_BACKLOG = new Set([
  "src/components/admin/ContractManagement.tsx",
  "src/components/draft/DraftRosterBoard.tsx",
]);

/**
 * Components render. Helper functions belong in src/lib/utils and prop types in
 * src/lib/types. Props derived from a hook's return value stay inline because
 * the types layer cannot import hooks.
 */
export function checkComponentContents(file, source) {
  const failures = [];
  const helpers =
    /^(?:export\s+)?(?:async\s+)?(?:function\s+([a-z]\w*)|const\s+([a-z]\w*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)(?:\s*:\s*[^=\n]+)?\s*=>)/gm;
  for (const match of source.matchAll(helpers)) {
    failures.push(
      `Component file declares helper "${match[1] ?? match[2]}", move it to src/lib/utils: ${file}`,
    );
  }
  if (INLINE_PROPS_BACKLOG.has(file)) return failures;
  const inlineProps =
    /^(?:export\s+)?function\s+(\w+)(?:<[^(]*>)?\(\{[^}]*\}:\s*\{([\s\S]*?)\}[^\n]*\)\s*\{$/gm;
  for (const match of source.matchAll(inlineProps)) {
    if (/ReturnType<\s*typeof use[A-Z]/.test(match[2])) continue;
    failures.push(
      `Component "${match[1]}" declares inline props, move them to src/lib/types: ${file}`,
    );
  }
  return failures;
}
