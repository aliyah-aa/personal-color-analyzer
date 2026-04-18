"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";

function GuideSuccessContent() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session_id");
  const pdfHref = useMemo(() => {
    if (!sessionId) return null;
    return `/api/guide/pdf?session_id=${encodeURIComponent(sessionId)}`;
  }, [sessionId]);

  return (
    <main className="relative min-h-screen overflow-hidden">
      <div
        className="pointer-events-none absolute -left-32 top-0 h-[420px] w-[420px] rounded-full bg-gradient-to-br from-gold-light/25 via-champagne/20 to-transparent blur-3xl"
        aria-hidden
      />
      <div className="relative mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 pb-20 pt-16 sm:px-8">
        <div className="rounded-2xl border border-champagne/80 bg-white/70 p-8 shadow-[0_20px_60px_-15px_rgba(44,40,37,0.08)] backdrop-blur-sm sm:p-10">
          <p className="text-[11px] font-medium uppercase tracking-[0.3em] text-gold">
            Thank you
          </p>
          <h1 className="font-display mt-3 text-3xl font-medium text-ink">
            Your style guide is ready
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-ink-soft sm:text-base">
            Your purchase is complete. Download your personalized luxury color edit — season,
            wardrobe palette, vanity notes, and what to set aside — as a printable PDF.
          </p>

          {pdfHref ? (
            <a
              href={pdfHref}
              download
              className="mt-8 inline-flex w-full items-center justify-center rounded-full bg-ink px-8 py-3.5 text-sm font-medium tracking-wide text-cream transition hover:bg-ink/90"
            >
              Download your style guide (PDF)
            </a>
          ) : (
            <p className="mt-8 text-sm text-red-800/90" role="alert">
              Missing payment session. Return home and unlock again from your results.
            </p>
          )}

          <Link
            href="/#upload"
            className="mt-6 block text-center text-sm font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline"
          >
            Back to analyzer
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function GuideSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-ink-soft">
          Loading…
        </div>
      }
    >
      <GuideSuccessContent />
    </Suspense>
  );
}
