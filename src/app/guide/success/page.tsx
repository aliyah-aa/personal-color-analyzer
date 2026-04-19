"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useMemo, useState } from "react";

const DEFAULT_PDF_NAME = "20260419, 14-30 - Chromatic-Portrait-Personal.pdf";

function parseFilenameFromContentDisposition(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*=UTF-8''([^;\s]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].replace(/["']/g, ""));
    } catch {
      return null;
    }
  }
  const quoted = /filename="([^"]+)"/i.exec(header);
  if (quoted) return quoted[1];
  const plain = /filename=([^;\s]+)/i.exec(header);
  if (plain) return plain[1].replace(/["']/g, "");
  return null;
}

function GuideSuccessContent() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session_id");
  const analysisKey = searchParams.get("analysis_key");
  const snapshot = searchParams.get("snapshot");
  const pdfHref = useMemo(() => {
    if (snapshot) {
      return `/api/guide/pdf?snapshot=${encodeURIComponent(snapshot)}`;
    }
    if (analysisKey) {
      return `/api/guide/pdf?analysis_key=${encodeURIComponent(analysisKey)}`;
    }
    if (sessionId) {
      return `/api/guide/pdf?session_id=${encodeURIComponent(sessionId)}`;
    }
    return null;
  }, [sessionId, analysisKey, snapshot]);

  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const downloadPdf = useCallback(async () => {
    if (!pdfHref) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      const res = await fetch(pdfHref, {
        method: "GET",
        credentials: "same-origin",
        headers: { Accept: "application/pdf" },
      });

      const contentType = res.headers.get("content-type") ?? "";

      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setDownloadError(
          typeof data?.error === "string" ? data.error : `Could not download (error ${res.status}).`,
        );
        return;
      }

      if (!contentType.toLowerCase().includes("application/pdf")) {
        setDownloadError("The server did not return a PDF. Try again in a moment.");
        return;
      }

      const blob = await res.blob();
      let filename =
        parseFilenameFromContentDisposition(res.headers.get("content-disposition")) ??
        DEFAULT_PDF_NAME;
      if (!filename.toLowerCase().endsWith(".pdf")) {
        filename = `${filename.replace(/\.[^.]+$/, "")}.pdf`;
      }

      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objectUrl);
    } catch {
      setDownloadError("Could not download. Check your connection and try again.");
    } finally {
      setDownloading(false);
    }
  }, [pdfHref]);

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
            Download your personalized luxury color edit — season, wardrobe palette,
            vanity notes, and what to set aside — as a printable PDF.
          </p>

          {pdfHref ? (
            <>
              <button
                type="button"
                onClick={downloadPdf}
                disabled={downloading}
                className="mt-8 inline-flex w-full items-center justify-center rounded-full bg-ink px-8 py-3.5 text-sm font-medium tracking-wide text-cream transition hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {downloading ? "Preparing PDF…" : "Download your style guide (PDF)"}
              </button>
              <p className="mt-3 text-center text-xs text-ink-soft">
                <a
                  href={pdfHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium underline-offset-4 hover:text-ink hover:underline"
                >
                  Open in browser
                </a>{" "}
                if the download does not start.
              </p>
            </>
          ) : (
            <p className="mt-8 text-sm text-red-800/90" role="alert">
              Missing download link. Return home and open the PDF guide again from your results.
            </p>
          )}

          {downloadError ? (
            <p className="mt-4 text-center text-sm text-red-800/90" role="alert">
              {downloadError}
            </p>
          ) : null}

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
