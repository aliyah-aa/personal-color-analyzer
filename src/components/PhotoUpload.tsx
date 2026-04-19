"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { sampleFaceColorsFromPreview } from "@/lib/client/face-colors";
import type { AnalysisResult } from "@/types/analysis";

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

/** Matches server `allowUnpaidPdf` (Stripe unless free-dev env is explicitly enabled). */
const unpaidPdfMode = process.env.NEXT_PUBLIC_ALLOW_UNPAID_PDF === "true";

export type { AnalysisResult };

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }
  return [];
}

function extractHex(label: string): string | null {
  const match = label.match(/#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\b/);
  return match ? match[0] : null;
}

export function PhotoUpload() {
  const inputRef = useRef<HTMLInputElement>(null);
  /** Selected image file kept in memory for analysis or upload flows */
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFile = useCallback((file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    setImage(file);
    setFileName(file.name);
    setAnalysis(null);
    setError(null);
    const url = URL.createObjectURL(file);
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onFile(e.target.files?.[0]);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    onFile(e.dataTransfer.files?.[0]);
  };

  const clear = () => {
    setImage(null);
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setFileName(null);
    setAnalysis(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const analyze = async () => {
    if (!image || !preview) return;
    setLoading(true);
    setError(null);
    setAnalysis(null);
    try {
      const sample = await sampleFaceColorsFromPreview(preview);
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skinHex: sample.skinHex,
          hairHex: sample.hairHex,
          eyeHex: sample.eyeHex,
          faceScore: sample.faceScore,
          samplingMode: sample.samplingMode,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        analysis?: AnalysisResult;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.analysis) {
        const msg =
          typeof data.error === "string"
            ? data.error
            : "Analysis failed. Please try again.";
        setError(msg);
        return;
      }
      setAnalysis(data.analysis);
    } catch {
      setError("Could not analyze this image. Try another photo in natural light.");
    } finally {
      setLoading(false);
    }
  };

  const unlockPdfGuide = async () => {
    if (!analysis) return;
    setCheckoutLoading(true);
    setError(null);
    try {
      let photoDataUrl: string | undefined;
      if (image) {
        photoDataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(new Error("Could not read photo"));
          r.readAsDataURL(image);
        });
      }
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          analysis: photoDataUrl ? { ...analysis, photoDataUrl } : analysis,
        }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(typeof data.error === "string" ? data.error : "Checkout could not start.");
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setCheckoutLoading(false);
    }
  };

  const bestColors = analysis ? asStringArray(analysis.bestColors) : [];
  const makeupItems = analysis ? asStringArray(analysis.makeupRecommendations) : [];
  const avoidColors = analysis ? asStringArray(analysis.colorsToAvoid) : [];

  return (
    <section
      className="relative mx-auto w-full max-w-2xl px-4 sm:px-6"
      aria-labelledby="upload-heading"
    >
      <div className="rounded-2xl border border-champagne/80 bg-white/60 p-6 shadow-[0_20px_60px_-15px_rgba(44,40,37,0.08)] backdrop-blur-sm sm:p-10">
        <h2
          id="upload-heading"
          className="font-display text-center text-2xl font-medium tracking-tight text-ink sm:text-3xl"
        >
          Upload your photo
        </h2>
        <p className="mt-2 text-center text-sm leading-relaxed text-ink-soft sm:text-base">
          Natural daylight, minimal makeup, neutral background — we sample skin /
          hair / eye pixels and classify with transparent math (no generative AI).
        </p>

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          capture="user"
          className="sr-only"
          onChange={handleChange}
          aria-label="Choose a selfie or portrait photo"
        />

        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="group mt-8 cursor-pointer rounded-xl border-2 border-dashed border-gold/35 bg-cream/80 transition-colors hover:border-gold/55 hover:bg-champagne/30"
        >
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-4 p-6 sm:min-h-[240px] sm:p-8">
            {preview ? (
              <>
                <div className="relative h-40 w-40 overflow-hidden rounded-full border-2 border-gold/40 shadow-inner sm:h-48 sm:w-48">
                  <Image
                    src={preview}
                    alt="Your uploaded preview"
                    fill
                    className="object-cover"
                    unoptimized
                  />
                </div>
                <p className="max-w-xs text-center text-xs text-ink-soft sm:text-sm">
                  {fileName}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      inputRef.current?.click();
                    }}
                    className="rounded-full border border-gold/40 bg-white px-5 py-2 text-sm font-medium text-ink transition hover:border-gold/60 hover:bg-champagne/40"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      clear();
                    }}
                    className="rounded-full px-5 py-2 text-sm font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline"
                  >
                    Remove
                  </button>
                </div>
              </>
            ) : (
              <>
                <div
                  className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/25 bg-white/90 text-gold transition group-hover:border-gold/45"
                  aria-hidden
                >
                  <svg
                    className="h-7 w-7"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.25}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                </div>
                <div className="text-center">
                  <p className="text-sm font-medium text-ink sm:text-base">
                    Drop your image here, or{" "}
                    <span className="text-gold underline decoration-gold/40 underline-offset-4">
                      browse
                    </span>
                  </p>
                  <p className="mt-2 text-xs text-ink-soft sm:text-sm">
                    JPG, PNG, WebP, GIF · max 10MB recommended
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        {preview && (
          <div className="mt-8 flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={analyze}
              disabled={loading || !image}
              className="inline-flex min-w-[200px] items-center justify-center rounded-full bg-ink px-10 py-3.5 text-sm font-medium tracking-wide text-cream transition hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <span
                    className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-cream/30 border-t-cream"
                    aria-hidden
                  />
                  Analyzing…
                </span>
              ) : (
                "Analyze"
              )}
            </button>
            {error && (
              <p className="max-w-md text-center text-sm text-red-800/90" role="alert">
                {error}
              </p>
            )}
          </div>
        )}

        {analysis && (
          <div
            className="mt-10 space-y-6 border-t border-champagne/80 pt-10"
            aria-live="polite"
          >
            <div className="rounded-2xl border border-gold/25 bg-gradient-to-br from-white/90 to-champagne/40 p-6 shadow-sm sm:p-8">
              <p className="text-[11px] font-medium uppercase tracking-[0.3em] text-gold">
                Your season
              </p>
              <h3 className="font-display mt-2 text-3xl font-medium text-ink sm:text-4xl">
                {analysis.seasonalType ?? "—"}
              </h3>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {analysis.confidence && (
                  <span className="inline-block rounded-full border border-gold/30 bg-white/60 px-3 py-1 text-xs font-medium capitalize text-ink-soft">
                    Confidence: {analysis.confidence}
                  </span>
                )}
                {typeof analysis.confidenceScore === "number" && (
                  <span className="inline-block rounded-full border border-champagne/90 bg-cream/60 px-3 py-1 text-xs font-medium text-ink-soft">
                    Score: {analysis.confidenceScore}/100
                  </span>
                )}
                {analysis.lightingQuality && (
                  <span className="inline-block rounded-full border border-champagne/90 bg-white/50 px-3 py-1 text-xs text-ink-soft">
                    Light: {analysis.lightingQuality}
                  </span>
                )}
              </div>
              {(analysis.skinHex || analysis.hairHex || analysis.eyeHex) && (
                <div className="mt-4 flex flex-wrap gap-3 text-xs text-ink-soft">
                  {analysis.skinHex && (
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="inline-block h-5 w-5 rounded-full border border-ink/10 shadow-inner"
                        style={{ backgroundColor: analysis.skinHex }}
                      />
                      Skin {analysis.skinHex}
                    </span>
                  )}
                  {analysis.hairHex && (
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="inline-block h-5 w-5 rounded-full border border-ink/10 shadow-inner"
                        style={{ backgroundColor: analysis.hairHex }}
                      />
                      Hair {analysis.hairHex}
                    </span>
                  )}
                  {analysis.eyeHex && (
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="inline-block h-5 w-5 rounded-full border border-ink/10 shadow-inner"
                        style={{ backgroundColor: analysis.eyeHex }}
                      />
                      Eyes {analysis.eyeHex}
                    </span>
                  )}
                </div>
              )}
              {analysis.methodology && (
                <p className="mt-4 rounded-xl border border-gold/20 bg-champagne/20 px-4 py-3 text-xs leading-relaxed text-ink-soft sm:text-sm">
                  {analysis.methodology}
                </p>
              )}
              {analysis.seasonNotes && (
                <p className="mt-4 text-sm leading-relaxed text-ink-soft sm:text-base">
                  {analysis.seasonNotes}
                </p>
              )}
            </div>

            {(analysis.undertone ||
              analysis.contrast ||
              analysis.undertoneRationale ||
              analysis.contrastRationale) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {(analysis.undertone || analysis.undertoneRationale) && (
                  <div className="rounded-2xl border border-champagne/90 bg-white/70 p-6 shadow-sm backdrop-blur-sm">
                    <h4 className="font-display text-sm font-medium uppercase tracking-wider text-gold">
                      Undertone
                    </h4>
                    {analysis.undertone && (
                      <p className="mt-2 font-medium capitalize text-ink">{analysis.undertone}</p>
                    )}
                    {analysis.undertoneRationale && (
                      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                        {analysis.undertoneRationale}
                      </p>
                    )}
                  </div>
                )}
                {(analysis.contrast || analysis.contrastRationale) && (
                  <div className="rounded-2xl border border-champagne/90 bg-white/70 p-6 shadow-sm backdrop-blur-sm">
                    <h4 className="font-display text-sm font-medium uppercase tracking-wider text-gold">
                      Contrast
                    </h4>
                    {analysis.contrast && (
                      <p className="mt-2 font-medium capitalize text-ink">{analysis.contrast}</p>
                    )}
                    {analysis.contrastRationale && (
                      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                        {analysis.contrastRationale}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {(analysis.depth || analysis.clarity) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {analysis.depth && (
                  <div className="rounded-2xl border border-champagne/90 bg-white/70 p-6 shadow-sm backdrop-blur-sm">
                    <h4 className="font-display text-sm font-medium uppercase tracking-wider text-gold">
                      Depth (skin)
                    </h4>
                    <p className="mt-2 font-medium capitalize text-ink">{analysis.depth}</p>
                    <p className="mt-2 text-xs text-ink-soft">
                      From HSL lightness of sampled skin — light / medium / deep bands.
                    </p>
                  </div>
                )}
                {analysis.clarity && (
                  <div className="rounded-2xl border border-champagne/90 bg-white/70 p-6 shadow-sm backdrop-blur-sm">
                    <h4 className="font-display text-sm font-medium uppercase tracking-wider text-gold">
                      Clarity
                    </h4>
                    <p className="mt-2 font-medium capitalize text-ink">{analysis.clarity}</p>
                    <p className="mt-2 text-xs text-ink-soft">
                      From average chroma of skin + hair — soft / medium / clear.
                    </p>
                  </div>
                )}
              </div>
            )}

            {(analysis.jewelryGuidance?.length || analysis.stylingTips?.length) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {analysis.jewelryGuidance && analysis.jewelryGuidance.length > 0 && (
                  <div className="rounded-2xl border border-champagne/90 bg-white/70 p-6 shadow-sm backdrop-blur-sm">
                    <h4 className="font-display text-sm font-medium uppercase tracking-wider text-gold">
                      Jewelry
                    </h4>
                    <ul className="mt-3 space-y-2 text-sm leading-relaxed text-ink-soft">
                      {analysis.jewelryGuidance.map((j, i) => (
                        <li key={i}>{j}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {analysis.stylingTips && analysis.stylingTips.length > 0 && (
                  <div className="rounded-2xl border border-champagne/90 bg-white/70 p-6 shadow-sm backdrop-blur-sm">
                    <h4 className="font-display text-sm font-medium uppercase tracking-wider text-gold">
                      Styling
                    </h4>
                    <ul className="mt-3 space-y-2 text-sm leading-relaxed text-ink-soft">
                      {analysis.stylingTips.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="grid gap-6 sm:grid-cols-2">
              <div className="flex h-full flex-col rounded-2xl border border-champagne/90 bg-white/70 p-6 shadow-sm backdrop-blur-sm sm:p-7">
                <h4 className="font-display text-lg font-medium text-ink">
                  Best colors
                </h4>
                <p className="mt-1 text-xs text-ink-soft">
                  Wear these near your face for harmony.
                </p>
                <ul className="mt-5 flex flex-col gap-3">
                  {bestColors.length === 0 ? (
                    <li className="text-sm text-ink-soft">No colors listed.</li>
                  ) : (
                    bestColors.map((label, index) => {
                      const hex = extractHex(label);
                      return (
                        <li
                          key={`${label}-${index}`}
                          className="flex items-center gap-3 rounded-xl border border-champagne/80 bg-cream/50 px-3 py-2.5 text-sm text-ink"
                        >
                          {hex ? (
                            <span
                              className="h-9 w-9 shrink-0 rounded-full border border-ink/10 shadow-inner"
                              style={{ backgroundColor: hex }}
                              title={hex}
                            />
                          ) : (
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gold/25 bg-white text-[10px] font-medium text-gold">
                              ◆
                            </span>
                          )}
                          <span className="leading-snug">{label}</span>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>

              <div className="flex h-full flex-col rounded-2xl border border-champagne/90 bg-white/70 p-6 shadow-sm backdrop-blur-sm sm:p-7">
                <h4 className="font-display text-lg font-medium text-ink">
                  Colors to avoid
                </h4>
                <p className="mt-1 text-xs text-ink-soft">
                  These tend to clash with your natural coloring.
                </p>
                <ul className="mt-5 flex flex-col gap-2.5">
                  {avoidColors.length === 0 ? (
                    <li className="text-sm text-ink-soft">None listed.</li>
                  ) : (
                    avoidColors.map((item, index) => (
                      <li
                        key={`${item}-${index}`}
                        className="flex gap-2 rounded-lg border border-red-900/10 bg-red-50/40 px-3 py-2 text-sm text-ink"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-900/35" />
                        <span className="leading-relaxed">{item}</span>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            </div>

            <div className="rounded-2xl border border-champagne/90 bg-white/70 p-6 shadow-sm backdrop-blur-sm sm:p-8">
              <h4 className="font-display text-lg font-medium text-ink">
                Makeup recommendations
              </h4>
              <p className="mt-1 text-xs text-ink-soft">
                Directional notes — adjust to your style and occasion.
              </p>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {makeupItems.length === 0 ? (
                  <li className="text-sm text-ink-soft sm:col-span-2">
                    No recommendations listed.
                  </li>
                ) : (
                  makeupItems.map((tip, index) => (
                    <li
                      key={`${tip}-${index}`}
                      className="flex gap-3 rounded-xl border border-gold/15 bg-champagne/25 px-4 py-3 text-sm leading-relaxed text-ink"
                    >
                      <span
                        className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold/15 text-xs font-medium text-gold"
                        aria-hidden
                      >
                        ✓
                      </span>
                      <span>{tip}</span>
                    </li>
                  ))
                )}
              </ul>
            </div>

            <div className="rounded-2xl border border-gold/30 bg-gradient-to-br from-champagne/50 to-white/80 p-6 sm:p-8">
              <h4 className="font-display text-lg font-medium text-ink">
                Luxury PDF style guide
              </h4>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                {unpaidPdfMode
                  ? "Download an editorial-style printable PDF: your color season, best clothing colors, makeup direction, and colors to avoid."
                  : "Download an editorial-style printable PDF: your color season, best clothing colors, makeup direction, and colors to avoid. One-time unlock via secure checkout."}
              </p>
              {!unpaidPdfMode && (
                <p className="mt-4 font-display text-2xl font-medium text-ink">£3</p>
              )}
              <button
                type="button"
                onClick={unlockPdfGuide}
                disabled={checkoutLoading}
                className="mt-6 inline-flex w-full items-center justify-center rounded-full border border-gold/40 bg-ink px-8 py-3.5 text-sm font-medium tracking-wide text-cream transition hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {checkoutLoading ? (
                  <span className="flex items-center gap-2">
                    <span
                      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-cream/30 border-t-cream"
                      aria-hidden
                    />
                    {unpaidPdfMode ? "Opening download page…" : "Opening Stripe checkout…"}
                  </span>
                ) : (
                  "Download PDF style guide"
                )}
              </button>
            </div>
          </div>
        )}

        <p className="mt-6 text-center text-xs leading-relaxed text-ink-soft/90">
          Analysis runs in your browser (face detection + color sampling) and on this
          server (math + templates). No generative-AI calls — your photo is not sent to
          a third-party model API for inference.
        </p>
      </div>
    </section>
  );
}
