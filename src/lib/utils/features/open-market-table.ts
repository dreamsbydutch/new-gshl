/**
 * Shared responsive typography and spacing tokens for Open Market tables
 * (Trade Block, My Block, and Waivers).
 * Compact on mobile (< sm) and roomier on desktop (sm:+).
 */
export const openMarketTable = {
  wrapper: "overflow-x-auto rounded-xl border bg-white",
  thead:
    "bg-slate-100 text-[10px] uppercase tracking-wide text-slate-600 sm:text-[11px]",
  th: "px-2 py-2 sm:px-2.5",
  thBorder: "border-l border-slate-200 px-2 py-2 sm:px-2.5",
  td: "px-2 py-2 align-middle sm:px-2.5 sm:py-2.5",
  tdBorder: "border-l border-slate-200 px-2 py-2 align-middle sm:px-2.5 sm:py-2.5",
  stickyTh:
    "sticky right-0 z-10 border-l border-slate-200 bg-slate-100 px-1.5 py-2 text-center shadow-[-4px_0_6px_-4px_rgba(15,23,42,0.12)] sm:px-2",
  stickyTd:
    "sticky right-0 z-10 border-l border-slate-200 bg-white px-1.5 py-1.5 align-middle shadow-[-4px_0_6px_-4px_rgba(15,23,42,0.12)] group-hover:bg-slate-50 sm:px-2",
  playerName:
    "text-[13px] font-semibold leading-snug text-slate-900 sm:text-sm",
  playerMeta:
    "mt-0.5 flex items-center gap-1 whitespace-nowrap text-[11px] leading-4 text-slate-600 sm:gap-1.5 sm:text-xs",
  ratingBadge:
    "inline-block shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums sm:px-2 sm:text-xs",
  perfBlock:
    "inline-flex min-w-[50px] shrink-0 flex-col items-center justify-center rounded-r border-l-[3px] px-1.5 py-0.5 tabular-nums leading-tight sm:min-w-[56px] sm:px-2",
  rankLabel: "text-[10px] text-slate-500 sm:text-[11px]",
  statLabel: "text-[9px] font-medium text-slate-500 sm:text-[10px]",
  statValue:
    "whitespace-nowrap text-[11px] font-semibold text-slate-800 sm:text-xs",
  nhlLogoSize: 14,
} as const;
