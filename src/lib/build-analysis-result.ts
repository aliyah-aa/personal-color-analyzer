import "server-only";

import type { AnalysisResult } from "@/types/analysis";
import {
  computeConfidenceScore,
  lightingQualityFromSkinL,
  type LightingQuality,
  type SamplingMode,
} from "@/lib/analysis-confidence";
import { parseHex, rgbToHex, rgbToHsl } from "@/lib/color-math";
import { classifySeasonFromRgb } from "@/lib/season-classifier";
import { getSeasonTemplate } from "@/lib/season-templates";

function paletteLines(
  entries: { name: string; hex: string }[],
  kind: string,
): string[] {
  return entries.map((e) => `${e.name} (${e.hex}) — ${kind}`);
}

export function buildDeterministicAnalysis(args: {
  skinHex: string;
  hairHex: string;
  eyeHex: string;
  faceScore: number | null;
  samplingMode: SamplingMode;
}): AnalysisResult {
  const skin = parseHex(args.skinHex);
  const hair = parseHex(args.hairHex);
  const eye = parseHex(args.eyeHex);
  if (!skin || !hair || !eye) {
    throw new Error("Invalid hex input.");
  }

  const { seasonKey, metrics, sorted } = classifySeasonFromRgb(skin, hair, eye);
  const template = getSeasonTemplate(seasonKey);
  const lighting: LightingQuality = lightingQualityFromSkinL(metrics.skinL);
  const { score, label } = computeConfidenceScore({
    faceScore: args.faceScore,
    samplingMode: args.samplingMode,
    metrics,
    sortedDistances: sorted,
    lighting,
  });

  const skinHsl = rgbToHsl(skin);
  const undertoneRationale = `Derived from sampled skin RGB ${rgbToHex(skin)} (H ${Math.round(skinHsl.h)}°, S ${(skinHsl.s * 100).toFixed(0)}%, L ${(skinHsl.l * 100).toFixed(0)}%). Warm/cool/olive uses fixed hue and channel rules — not a model guess.`;

  const contrastRationale = `Contrast from HSL lightness spread across skin (${(metrics.skinL * 100).toFixed(0)}), hair (${(metrics.hairL * 100).toFixed(0)}), and eyes (${(metrics.eyeL * 100).toFixed(0)}): Δ ≈ ${metrics.contrastSpread.toFixed(1)} → ${metrics.contrast}.`;

  const methodology =
    "This reading is rules-based: we sample cheek / forehead / jaw skin pixels (when a face is detected), hair above the face, and an eye band, convert to hex → HSL, then score undertone, depth, contrast, and clarity with fixed thresholds. Your season follows a fixed undertone × contrast × clarity (and depth where needed) mapping — no generative AI, no per-request API cost.";

  const seasonNotes = [
    template.tagline,
    `Metrics: undertone ${metrics.undertone}, depth ${metrics.depth}, clarity ${metrics.clarity}, contrast ${metrics.contrast}.`,
    template.trustNote,
  ].join(" ");

  const bestColors = [
    ...paletteLines(template.palette.clothing, "clothing near the face"),
    ...paletteLines(template.palette.neutrals, "neutrals"),
  ];

  const makeupRecommendations = template.palette.makeup.map(
    (m) => `${m.name} (${m.hex})`,
  );

  const colorsToAvoid = template.avoid;

  return {
    seasonalType: template.displayName,
    seasonKey,
    seasonNotes,
    confidence: label,
    confidenceScore: score,
    undertone: metrics.undertone,
    undertoneRationale,
    contrast: metrics.contrast,
    contrastRationale,
    depth: metrics.depth,
    clarity: metrics.clarity,
    methodology,
    lightingQuality: lighting,
    skinHex: args.skinHex,
    hairHex: args.hairHex,
    eyeHex: args.eyeHex,
    bestColors,
    makeupRecommendations,
    colorsToAvoid,
    jewelryGuidance: template.jewelry,
    stylingTips: template.stylingTips,
    trustNote: template.trustNote,
    samplingMode: args.samplingMode,
  };
}
