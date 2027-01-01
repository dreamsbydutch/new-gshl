"use client";
import { useState } from "react";
import Image from "next/image";
import { ArrowUpRight, Newspaper } from "lucide-react";
import { usePlayerNews } from "@gshl-hooks/main/usePlayerNews";
import type {
  NewsPhotoProps,
  PlayerRecentNewsProps,
} from "@gshl-lib/types/player-props";

function NewsPhoto({ src }: NewsPhotoProps) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative aspect-video overflow-hidden bg-gradient-to-br from-cyan-900 to-slate-950">
      {src && !failed ? (
        <Image
          unoptimized
          fill
          src={src}
          alt=""
          sizes="(max-width: 640px) 100vw, 640px"
          onError={() => setFailed(true)}
          className="object-cover transition-transform duration-300 motion-safe:group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full items-center justify-center text-cyan-100/40">
          <Newspaper aria-hidden="true" size={40} strokeWidth={1} />
        </div>
      )}
    </div>
  );
}

export function PlayerRecentNews({ nhlApiId }: PlayerRecentNewsProps) {
  const query = usePlayerNews(nhlApiId);
  const items = query.data?.items ?? [];
  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-50 text-cyan-800">
          <Newspaper aria-hidden="true" size={20} />
        </span>
        <div>
          <h3 className="text-lg font-semibold">In the headlines</h3>
          <p className="text-xs text-slate-500">
            The latest stories from NHL.com
          </p>
        </div>
      </div>
      {query.isLoading && (
        <div
          role="status"
          className="rounded-2xl bg-slate-50 p-8 text-sm text-slate-500"
        >
          Loading the latest stories…
        </div>
      )}
      {query.error && (
        <p
          role="status"
          className="rounded-2xl bg-slate-50 p-6 text-sm text-slate-500"
        >
          {query.error}
        </p>
      )}
      {items.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {items.map((item, index) => (
            <li key={item.id} className={index === 0 ? "sm:col-span-2" : ""}>
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`group block h-full overflow-hidden rounded-2xl border border-slate-200 bg-white transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-700 ${index === 0 ? "sm:grid sm:grid-cols-2 sm:items-center sm:bg-slate-950 sm:text-white" : ""}`}
              >
                <NewsPhoto key={item.imageUrl} src={item.imageUrl} />
                <div className="space-y-3 p-4 sm:p-5">
                  <div
                    className={`flex flex-wrap items-center gap-2 text-xs ${index === 0 ? "text-slate-500 sm:text-slate-300" : "text-slate-500"}`}
                  >
                    {index === 0 && (
                      <span className="rounded-full bg-cyan-100 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-cyan-900">
                        Latest story
                      </span>
                    )}
                    <time dateTime={item.date}>
                      {new Date(item.date).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        timeZone: "UTC",
                      })}
                    </time>
                  </div>
                  <h4
                    className={
                      index === 0
                        ? "text-lg font-bold leading-snug sm:text-xl"
                        : "text-sm font-semibold leading-relaxed"
                    }
                  >
                    {item.headline}
                  </h4>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${index === 0 ? "text-cyan-800 sm:text-cyan-200" : "text-cyan-800"}`}
                  >
                    Read on NHL.com{" "}
                    <ArrowUpRight aria-hidden="true" size={14} />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
      {!query.isLoading && !query.error && !items.length && (
        <p className="rounded-2xl border border-dashed bg-slate-50 p-8 text-center text-sm text-slate-500">
          {nhlApiId
            ? "No recent stories for this player. Check back after their next headline moment."
            : "News isn’t available for this player yet."}
        </p>
      )}
    </section>
  );
}
