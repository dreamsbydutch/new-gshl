import { TradeEvaluator } from "@gshl-components/league-office/TradeEvaluator";
import { requireActiveUser } from "@gshl-lib/auth/require-user";
import type { ProtectedRoutePageProps } from "@gshl-types";

export default async function TradeEvaluatorPage({
  searchParams,
}: ProtectedRoutePageProps) {
  await requireActiveUser("/trade-evaluator", await searchParams);
  return <TradeEvaluator />;
}
