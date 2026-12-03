"use client";
import { usePlayerNews } from "@gshl-hooks/main/usePlayerNews";
export function PlayerRecentNews({ nhlApiId }: { nhlApiId?: string | null }) {
  const query = usePlayerNews(nhlApiId);
  return (
    <section className="space-y-4">
      <h3 className="text-lg font-semibold">Recent news</h3>
      {query.isLoading && <p role="status">Loading recent news…</p>}
      {query.error && (
        <p role="status" className="text-sm text-slate-500">
          {query.error}
        </p>
      )}
      <ul className="divide-y rounded-xl border">
        {query.data?.items.map((item) => (
          <li key={item.id} className="p-4">
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-semibold text-slate-900 hover:text-cyan-800"
            >
              {item.headline}
            </a>
            <p className="mt-2 text-xs text-slate-500">
              NHL.com ·{" "}
              <time dateTime={item.date}>{item.date.slice(0, 10)}</time>
            </p>
          </li>
        ))}
      </ul>
      {!query.isLoading && !query.error && !query.data?.items.length && (
        <p className="text-sm text-slate-500">
          {nhlApiId
            ? "No recent NHL.com stories tagged for this player."
            : "No NHL player ID is available for news."}
        </p>
      )}
      <p className="text-xs text-slate-500">
        Player-tagged NHL.com headlines · Updated up to every 15 minutes.
      </p>
    </section>
  );
}
