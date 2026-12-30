"use client";
export default function InternationalError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl p-8">
      <p role="alert">The international archive could not be loaded.</p>
      <button
        onClick={reset}
        className="mt-4 rounded-lg bg-slate-900 px-4 py-3 text-white"
      >
        Try again
      </button>
    </main>
  );
}
