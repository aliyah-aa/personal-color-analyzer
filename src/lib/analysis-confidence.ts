import type { ClassifierMetrics, SeasonKey } from "@/lib/season-classifier";

export type SamplingMode = "face_regions" | "fallback_center";

export type LightingQuality = "good" | "fair" | "poor";

/**
 * Lighting tolerance: flag likely over/under-exposure from skin lightness alone.
 * (Stricter checks can add per-patch variance from the client later.)
 */
export function lightingQualityFromSkinL(skinL: number): LightingQuality {
  if (skinL >= 0.32 && skinL <= 0.82) return "good";
  if (skinL >= 0.24 && skinL <= 0.9) return "fair";
  return "poor";
}

/**
 * Confidence score 0–100 from deterministic signals + classifier margin.
 * Not a statistical confidence — a transparency score for the user.
 */
export function computeConfidenceScore(args: {
  faceScore: number | null;
  samplingMode: SamplingMode;
  metrics: ClassifierMetrics;
  sortedDistances: { key: SeasonKey; distance: number }[];
  lighting: LightingQuality;
}): { score: number; label: "low" | "medium" | "high" } {
  let score = 68;

  if (args.samplingMode === "face_regions") score += 10;
  else score -= 14;

  const fs = args.faceScore;
  if (fs != null) {
    if (fs >= 0.85) score += 10;
    else if (fs >= 0.65) score += 5;
    else if (fs < 0.45) score -= 8;
  }

  const L = args.metrics.skinL;
  if (L >= 0.36 && L <= 0.8) score += 6;
  if (L < 0.22 || L > 0.92) score -= 12;

  if (args.lighting === "fair") score -= 4;
  if (args.lighting === "poor") score -= 14;

  const first = args.sortedDistances[0]?.distance ?? 0;
  const second = args.sortedDistances[1]?.distance ?? first;
  const margin = second - first;
  if (margin < 0.045) score -= 20;
  else if (margin < 0.09) score -= 10;

  score = Math.round(Math.min(100, Math.max(0, score)));

  const label: "low" | "medium" | "high" =
    score >= 78 ? "high" : score >= 52 ? "medium" : "low";

  return { score, label };
}
