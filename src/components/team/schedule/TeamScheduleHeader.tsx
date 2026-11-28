"use client";

export const scheduleGrid =
  "grid grid-cols-[3.5rem_minmax(0,1fr)_4.5rem] items-center gap-x-2 px-2 sm:grid-cols-[4rem_minmax(0,1fr)_5rem_6rem] lg:grid-cols-[4rem_9rem_minmax(0,1fr)_6rem_9rem_6rem]";

export function TeamScheduleHeader() {
  return (
    <div
      className={
        scheduleGrid +
        " mb-1 text-center font-varela text-xs font-semibold text-slate-600"
      }
    >
      <div>Week</div>
      <div className="hidden lg:block">Dates</div>
      <div className="text-left">Opponent</div>
      <div className="hidden sm:block">Venue</div>
      <div className="hidden lg:block">Opp. conference</div>
      <div>Score</div>
    </div>
  );
}
