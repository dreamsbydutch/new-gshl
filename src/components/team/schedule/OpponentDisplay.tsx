"use client";

export function OpponentDisplay({ opponentText }: { opponentText: string }) {
  return (
    <div className="min-w-0 text-left font-varela text-sm sm:text-base">
      {opponentText.startsWith("@ ") ? (
        <>
          <span className="sm:hidden">@ </span>
          {opponentText.slice(2)}
        </>
      ) : (
        opponentText
      )}
    </div>
  );
}
