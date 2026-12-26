"use client";

import { PlayerProfileTrigger } from "@gshl-components/player/PlayerProfileTrigger";
import { useEffect, useId, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useSubmitUfaOffer } from "@gshl-hooks";
import { Button } from "@gshl-ui";
import { cn, formatMoney } from "@gshl-utils";
import type { UfaFreeAgentView } from "@gshl-types";

/** A visible, staged binding-offer form shared by UFA cards and tables. */
export function UfaOfferForm({
  player,
  variant = "table",
  preview = false,
}: {
  player: UfaFreeAgentView;
  preview?: boolean;
  variant?: "inline" | "table";
}) {
  const firstAffordableTerm = player.affordableTerms[0] ?? 1;
  const [years, setYears] = useState<number>(firstAffordableTerm);
  const [message, setMessage] = useState<string | null>(null);
  const [isReviewing, setIsReviewing] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const termRef = useRef<HTMLSelectElement>(null);
  const reviewButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const wasReviewingRef = useRef(false);
  const fieldId = useId();
  const helperId = useId();
  const confirmationId = useId();
  const inline = variant === "inline";
  useEffect(() => {
    if (inline) termRef.current?.focus({ preventScroll: true });
  }, [inline]);
  const mutation = useSubmitUfaOffer({
    onSuccess: () => {
      setIsReviewing(false);
      setIsSubmitted(true);
      setMessage("Binding offer submitted.");
    },
    onError: setMessage,
  });
  const selectedAffordable = player.affordableTerms.includes(
    years as 1 | 2 | 3,
  );

  useEffect(() => {
    if (!player.canOffer) {
      setIsReviewing(false);
    }
    if (!selectedAffordable) {
      setYears(firstAffordableTerm);
      setIsReviewing(false);
    }
  }, [firstAffordableTerm, player.canOffer, selectedAffordable]);

  useEffect(() => {
    if (isSubmitted) {
      statusRef.current?.focus();
    } else if (isReviewing) {
      if (preview) cancelButtonRef.current?.focus();
      else confirmButtonRef.current?.focus();
    } else if (wasReviewingRef.current && !isSubmitted) {
      reviewButtonRef.current?.focus();
    }
    wasReviewingRef.current = isReviewing;
  }, [isReviewing, isSubmitted, preview]);
  const helperText =
    message ??
    player.disabledReason ??
    (preview
      ? "Preview only. No salary will be reserved."
      : player.existingOffer
        ? "Binding offer submitted."
        : "Salary is reserved while the offer is pending.");

  if (player.existingOffer) {
    return (
      <div
        role="status"
        className={cn(
          "rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-left text-xs text-emerald-900",
          inline ? "w-full" : "min-w-[12rem]",
        )}
      >
        <p className="flex items-center gap-2 font-bold">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Offer submitted
        </p>
        <p className="mt-1">
          {player.existingOffer.years} year
          {player.existingOffer.years === 1 ? "" : "s"} at{" "}
          {formatMoney(player.salary)} per season
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "text-left",
        inline ? "w-full" : "w-max min-w-[12rem] max-w-[16rem]",
      )}
      aria-busy={mutation.isPending || undefined}
    >
      {isReviewing ? (
        <div
          className={cn(
            "rounded-lg border border-amber-300 bg-amber-50",
            inline ? "flex flex-wrap items-center gap-2 p-2" : "p-3",
          )}
        >
          <p
            id={confirmationId}
            className={cn(
              "text-xs leading-snug text-amber-950",
              inline && "min-w-0 flex-[1_1_14rem]",
            )}
          >
            Submit a binding {years}-year offer to{" "}
            <span className="font-bold">
              <PlayerProfileTrigger
                playerId={player.id}
                name={player.fullName}
              />
            </span>{" "}
            at <span className="font-bold">{formatMoney(player.salary)}</span>{" "}
            per season? This salary is reserved while the offer is pending.
          </p>
          <div
            className={cn(
              "gap-2",
              inline ? "flex flex-wrap" : "mt-3 grid grid-cols-2",
            )}
          >
            <Button
              type="button"
              ref={cancelButtonRef}
              variant="outline"
              className="min-h-11 px-2"
              disabled={mutation.isPending}
              onClick={() => setIsReviewing(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              ref={confirmButtonRef}
              className="min-h-11 whitespace-normal px-2 leading-tight"
              disabled={
                preview ||
                !player.canOffer ||
                !selectedAffordable ||
                mutation.isPending
              }
              onClick={() => {
                setMessage(null);
                if (preview) return;
                mutation.mutate({
                  playerId: player.id,
                  contractLength: years as 1 | 2 | 3,
                });
              }}
              aria-label={
                preview
                  ? "Submission disabled in preview"
                  : `Confirm binding ${years}-year offer for ${player.fullName} at ${formatMoney(player.salary)} per season`
              }
              aria-describedby={`${confirmationId} ${helperId}`}
            >
              {preview
                ? "Preview only"
                : mutation.isPending
                  ? "Submitting…"
                  : "Confirm offer"}
            </Button>
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "gap-2",
            inline ? "flex flex-wrap items-center" : "flex items-center",
          )}
        >
          <label
            htmlFor={fieldId}
            className={cn("min-w-0", inline && "flex-[0_1_7rem]")}
          >
            <span className="sr-only">Contract term</span>
            <select
              ref={termRef}
              id={fieldId}
              aria-describedby={helperId}
              value={years}
              disabled={!player.canOffer || mutation.isPending || isSubmitted}
              onChange={(event) => {
                setYears(Number(event.target.value));
                setIsReviewing(false);
                setMessage(null);
              }}
              className={cn(
                "min-h-10 rounded-md border bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                inline ? "w-full" : "w-24",
              )}
            >
              {[1, 2, 3].map((term) => (
                <option
                  key={term}
                  value={term}
                  disabled={!player.affordableTerms.includes(term as 1 | 2 | 3)}
                >
                  {term} year{term === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
          <Button
            ref={reviewButtonRef}
            type="button"
            disabled={
              !player.canOffer ||
              !selectedAffordable ||
              mutation.isPending ||
              isSubmitted
            }
            title={player.disabledReason ?? undefined}
            onClick={() => {
              setMessage(null);
              setIsReviewing(true);
            }}
            className={cn(
              "min-h-10 px-3 text-sm font-bold leading-tight",
              inline
                ? "flex-[1_1_7rem] whitespace-normal"
                : "whitespace-nowrap",
            )}
            aria-describedby={helperId}
            aria-label={`Review binding offer for ${player.fullName}`}
          >
            Review offer
          </Button>
        </div>
      )}

      <p
        ref={statusRef}
        id={helperId}
        tabIndex={isSubmitted ? -1 : undefined}
        aria-live="polite"
        role={message ? (isSubmitted ? "status" : "alert") : undefined}
        className={cn(
          "text-xs leading-snug",
          inline ? "mt-0.5" : "mt-2",
          isSubmitted
            ? "text-emerald-700"
            : message
              ? "text-destructive"
              : "text-muted-foreground",
        )}
      >
        {helperText}
      </p>
    </div>
  );
}
