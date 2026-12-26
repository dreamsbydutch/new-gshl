import { ContractStatus } from "../domain/constants";

export const contractStyles = {
  term: {
    label: "Signed beyond this season",
    shade: "bg-green-50",
    border: "border-green-300",
    text: "text-emerald-800",
  },
  RFA: {
    label: "Pending RFA",
    shade: "bg-orange-50",
    border: "border-orange-300",
    text: "text-orange-700",
  },
  UFA: {
    label: "Pending UFA",
    shade: "bg-red-50",
    border: "border-red-300",
    text: "text-red-700",
  },
  expiring: {
    label: "Expiring",
    shade: "bg-slate-100",
    border: "border-slate-300",
    text: "text-slate-700",
  },
} as const;

export function contractOutlook(years: number | null, status?: string | null) {
  if (years == null || !Number.isFinite(years) || years < 1) return undefined;
  if (years > 1) return contractStyles.term;
  if (status === ContractStatus.RFA) return contractStyles.RFA;
  if (status === ContractStatus.UFA) return contractStyles.UFA;
  return contractStyles.expiring;
}
