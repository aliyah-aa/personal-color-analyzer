import type { Undertone } from "@/lib/color-math";
import {
  clarityFromSaturation,
  contrastFromLightness,
  depthFromSkinLightness,
  hslLightness,
  hslSaturation,
  inferUndertone,
  rgbToHsl,
  type RGB,
} from "@/lib/color-math";

export const SEASON_KEYS = [
  "light_spring",
  "warm_spring",
  "clear_spring",
  "light_summer",
  "cool_summer",
  "soft_summer",
  "warm_autumn",
  "deep_autumn",
  "soft_autumn",
  "cool_winter",
  "deep_winter",
  "clear_winter",
] as const;

export type SeasonKey = (typeof SEASON_KEYS)[number];

/** Feature vector: undertone axis, skin L, contrast norm, chroma — all roughly 0..1 except axis ∈ [-1,1]. */
function undertoneAxis(u: Undertone): number {
  switch (u) {
    case "warm":
      return 0.88;
    case "cool":
      return -0.88;
    case "olive":
      return -0.18;
    default:
      return 0;
  }
}

function featureVector(skin: RGB, hair: RGB, eye: RGB, undertone: Undertone): number[] {
  const Ls = hslLightness(skin);
  const Lh = hslLightness(hair);
  const Le = hslLightness(eye);
  const { spread } = contrastFromLightness(Ls, Lh, Le);
  const Ss = hslSaturation(skin);
  const Sh = hslSaturation(hair);
  const chroma = (Ss + Sh) / 2;
  return [undertoneAxis(undertone), Ls, Math.min(1, spread / 52), chroma];
}

/**
 * Hand-tuned centroids in the same feature space (nearest wins).
 * Adjust these to taste; all logic is transparent and on-device/server-side.
 */
const CENTROIDS: Record<SeasonKey, number[]> = {
  light_spring: [0.88, 0.74, 0.42, 0.42],
  warm_spring: [0.9, 0.62, 0.48, 0.52],
  clear_spring: [0.88, 0.58, 0.54, 0.62],
  light_summer: [-0.78, 0.72, 0.34, 0.26],
  cool_summer: [-0.82, 0.56, 0.38, 0.3],
  soft_summer: [-0.76, 0.48, 0.24, 0.16],
  warm_autumn: [0.84, 0.46, 0.38, 0.34],
  deep_autumn: [0.82, 0.34, 0.58, 0.38],
  soft_autumn: [0.78, 0.44, 0.3, 0.2],
  cool_winter: [-0.88, 0.54, 0.68, 0.48],
  deep_winter: [-0.9, 0.34, 0.64, 0.44],
  clear_winter: [-0.86, 0.5, 0.78, 0.72],
};

function l2(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

export type ClassifierMetrics = {
  undertone: Undertone;
  undertoneLabel: string;
  contrast: "low" | "medium" | "high";
  contrastSpread: number;
  depth: "light" | "medium" | "deep";
  clarity: "soft" | "medium" | "clear";
  skinL: number;
  hairL: number;
  eyeL: number;
};

export function computeMetrics(skin: RGB, hair: RGB, eye: RGB): ClassifierMetrics {
  const undertone = inferUndertone(skin);
  const skinL = hslLightness(skin);
  const hairL = hslLightness(hair);
  const eyeL = hslLightness(eye);
  const { level: contrast, spread: contrastSpread } = contrastFromLightness(
    skinL,
    hairL,
    eyeL,
  );
  const depth = depthFromSkinLightness(skinL);
  const clarity = clarityFromSaturation(hslSaturation(skin), hslSaturation(hair));
  return {
    undertone,
    undertoneLabel: undertone,
    contrast,
    contrastSpread,
    depth,
    clarity,
    skinL,
    hairL,
    eyeL,
  };
}

export function classifySeasonFromRgb(
  skin: RGB,
  hair: RGB,
  eye: RGB,
): {
  seasonKey: SeasonKey;
  metrics: ClassifierMetrics;
  distances: Record<SeasonKey, number>;
  sorted: { key: SeasonKey; distance: number }[];
} {
  const metrics = computeMetrics(skin, hair, eye);
  const v = featureVector(skin, hair, eye, metrics.undertone);
  const distances = {} as Record<SeasonKey, number>;
  for (const key of SEASON_KEYS) {
    distances[key] = l2(v, CENTROIDS[key]);
  }
  const sorted = SEASON_KEYS.map((key) => ({
    key,
    distance: distances[key],
  })).sort((a, b) => a.distance - b.distance);

  // Neutral undertone: nudge between sister Soft seasons using hue (warm side → autumn)
  let seasonKey = sorted[0].key;
  if (metrics.undertone === "neutral" && metrics.contrast === "medium" && metrics.clarity === "soft") {
    const h = rgbToHsl(skin).h;
    const towardWarm = (h >= 15 && h <= 110) || h >= 300;
    seasonKey = towardWarm ? "soft_autumn" : "soft_summer";
  }

  return { seasonKey, metrics, distances, sorted };
}
