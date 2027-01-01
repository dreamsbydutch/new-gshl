"use client";

import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import Image from "next/image";
import { createContext, useContext, useEffect, useState } from "react";
import { NHLLogo } from "@gshl-components/player/NHLLogo";
import { WhatsAppShareButton } from "@gshl-components/ui/WhatsAppShareButton";
import { useAuthSession, useUfaOverview } from "@gshl-hooks";
import { FreeAgencySkeleton } from "@gshl-skeletons";
import { TableViewport } from "@gshl-ui";
import {
  formatMoney,
  formatPercentage,
  formatUfaSigningDate,
} from "@gshl-utils";
import { buildUfaOffersWhatsAppShareMessage } from "@gshl-utils/features/whatsapp-messages";
import { canShareOwnerContent } from "@gshl-utils/features/whatsapp-share";

import { UfaMarket } from "./UfaMarket";
import type {
  GshlTeamLogoProps,
  OfferClockProps,
  CountdownProps,
  ActiveOffersProps,
  UfaLeagueOfficeProps,
} from "@gshl-lib/types/contracts-props";

function GshlTeamLogo({ src, alt }: GshlTeamLogoProps) {
  return src ? (
    <Image
      src={src}
      alt={alt}
      width={36}
      height={36}
      className="h-8 w-8 shrink-0 object-contain sm:h-9 sm:w-9"
    />
  ) : (
    <span className="text-xs text-muted-foreground">—</span>
  );
}

const OfferTime = createContext(0);

function OfferClock({ children }: OfferClockProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);
  return <OfferTime.Provider value={now}>{children}</OfferTime.Provider>;
}

function Countdown({ deadlineAt }: CountdownProps) {
  const now = useContext(OfferTime);
  const seconds = Math.max(0, Math.floor((deadlineAt - now) / 1_000));
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const remainder = seconds % 60;
  const accessibleTime =
    seconds === 0
      ? "Offer resolution pending"
      : `${days} days, ${hours} hours, ${minutes} minutes, ${remainder} seconds remaining`;
  return (
    <span
      className="whitespace-nowrap font-mono text-xs font-semibold"
      aria-label={accessibleTime}
    >
      {seconds === 0
        ? "Resolving…"
        : `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(remainder).padStart(2, "0")}s`}
    </span>
  );
}

function ActiveOffers({ groups, canShare }: ActiveOffersProps) {
  return (
    <section
      className="w-full min-w-0 max-w-full space-y-2 overflow-hidden sm:space-y-3"
      aria-labelledby="ufa-active-offers"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="ufa-active-offers" className="text-base font-bold sm:text-lg">
          UFA Contract Offers
        </h3>
        {canShare && groups.length > 0 ? (
          <WhatsAppShareButton
            message={buildUfaOffersWhatsAppShareMessage(groups)}
            path="/leagueoffice?view=freeAgents"
            label="Share offers"
          />
        ) : null}
      </div>
      {groups.length === 0 ? (
        <p className="rounded-lg border border-dashed p-2 text-xs text-muted-foreground sm:p-4 sm:text-sm">
          No UFA offers are currently pending.
        </p>
      ) : (
        <TableViewport
          ariaLabel="Pending unrestricted free-agent offers"
          scrollHint="Scroll to compare every pending offer"
        >
          <table className="w-max min-w-[640px] text-center text-[10px] sm:min-w-full sm:text-sm">
            <caption className="sr-only">
              Pending unrestricted free-agent offers by player and franchise
            </caption>
            <thead className="bg-muted/70 text-[8px] uppercase sm:text-xs">
              <tr className="border-b border-border/70">
                <th
                  scope="col"
                  className="sticky left-0 z-30 w-28 min-w-28 max-w-28 border-r bg-muted px-1.5 py-1 text-left sm:static sm:z-auto sm:w-auto sm:min-w-[10rem] sm:max-w-none sm:border-0 sm:px-3 sm:py-3"
                >
                  Player
                </th>
                <th
                  scope="col"
                  className="whitespace-nowrap px-1 py-1 sm:px-3 sm:py-3"
                >
                  Pos
                </th>
                <th
                  scope="col"
                  className="whitespace-nowrap px-1 py-1 sm:px-3 sm:py-3"
                >
                  Salary
                </th>
                <th
                  scope="col"
                  className="whitespace-nowrap px-1 py-1 sm:px-3 sm:py-3"
                >
                  GSHL Team
                </th>
                <th
                  scope="col"
                  className="whitespace-nowrap px-1 py-1 sm:px-3 sm:py-3"
                >
                  Years
                </th>
                <th
                  scope="col"
                  className="whitespace-nowrap px-1 py-1 sm:px-3 sm:py-3"
                >
                  Odds
                </th>
                <th
                  scope="col"
                  className="whitespace-nowrap px-1 py-1 sm:px-3 sm:py-3"
                >
                  Time Left
                </th>
              </tr>
            </thead>
            <tbody>
              {groups.flatMap((group) =>
                group.offers.map((offer) => (
                  <tr
                    key={offer.id}
                    className="group border-b border-border odd:bg-background even:bg-muted/35 hover:bg-muted/60"
                  >
                    <th
                      scope="row"
                      className="sticky left-0 z-20 w-28 min-w-28 max-w-28 border-r bg-inherit px-1.5 py-1 text-left text-[10px] font-semibold group-hover:bg-muted sm:static sm:z-auto sm:w-auto sm:min-w-[10rem] sm:max-w-none sm:border-0 sm:px-3 sm:py-3 sm:text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <NHLLogo
                          team={
                            group.player?.nhlTeamLogoUrl
                              ? {
                                  name: group.player.nhlTeam || "NHL team",
                                  logoUrl: group.player.nhlTeamLogoUrl,
                                }
                              : undefined
                          }
                          size={16}
                          className="mx-0 shrink-0"
                        />
                        <span
                          className="truncate"
                          title={group.player?.fullName ?? "Unavailable player"}
                        >
                          <PlayerProfileTrigger
                            playerId={group.player?.id}
                            name={
                              group.player?.fullName ?? "Unavailable player"
                            }
                          />
                        </span>
                      </div>
                    </th>
                    <td className="whitespace-nowrap px-1 py-1 sm:px-3 sm:py-3">
                      {group.player?.displayPositions.join("/") ?? "—"}
                    </td>
                    <td className="whitespace-nowrap bg-muted/25 px-1 py-1 font-bold tabular-nums text-foreground sm:px-3 sm:py-3">
                      {formatMoney(offer.salary)}
                    </td>
                    <td className="whitespace-nowrap px-1 py-1 sm:px-3 sm:py-3">
                      <div className="flex items-center justify-center gap-2">
                        <GshlTeamLogo
                          src={offer.franchiseLogoUrl}
                          alt={offer.franchiseName}
                        />
                        <span
                          className="max-w-28 truncate"
                          title={offer.franchiseName}
                        >
                          {offer.franchiseName}
                        </span>
                      </div>
                    </td>
                    <td className="px-1 py-1 sm:px-3 sm:py-3">{offer.years}</td>
                    <td className="px-1 py-1 font-bold sm:px-3 sm:py-3">
                      {formatPercentage(offer.probability, true)}
                    </td>
                    <td className="px-1 py-1 sm:px-3 sm:py-3">
                      <Countdown deadlineAt={group.deadlineAt} />
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </TableViewport>
      )}
    </section>
  );
}

export function UfaLeagueOffice({
  preview = false,
  selectedPositions,
}: UfaLeagueOfficeProps) {
  const { session } = useAuthSession();
  const query = useUfaOverview();
  if (query.isLoading) return <FreeAgencySkeleton />;
  if (!query.data)
    return <p className="text-destructive">Unable to load free agents.</p>;
  const { window, freeAgents, offerGroups, viewer } = query.data;
  return (
    <div className="w-full min-w-0 space-y-3">
      {!preview && offerGroups.length > 0 && (
        <details className="border-b pb-2">
          <summary className="cursor-pointer py-2 text-sm font-semibold">
            Active UFA negotiations ({offerGroups.length})
          </summary>
          <OfferClock>
            <ActiveOffers
              groups={offerGroups}
              canShare={canShareOwnerContent(session?.user.role)}
            />
          </OfferClock>
        </details>
      )}
      {window.isOpen || preview ? (
        <UfaMarket
          preview={preview}
          statSeasons={query.data.statSeasons}
          players={freeAgents}
          owner={viewer.isSignedInOwner}
          selectedPositions={selectedPositions}
        />
      ) : (
        <section className="space-y-1 border-y py-3 text-sm">
          <h2 className="font-semibold">Offseason free agency is closed</h2>
          <p className="text-slate-600">
            Teams re-sign their RFAs first. Eligible unsigned players become
            UFAs after re-signing ends
            {window.signingEndDate
              ? " on " + formatUfaSigningDate(window.signingEndDate)
              : ""}
            . Offers close when the draft starts.
          </p>
        </section>
      )}
    </div>
  );
}
