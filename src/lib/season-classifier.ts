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

/**
 * Every result is one row from the fixed mapping (undertone / contrast / third column):
 * Cool · High · Clear → Cool Winter; Cool · High · Clear+bright → Clear Winter;
 * Cool · Medium · Deep → Deep Winter; Cool · Low · Soft → Soft Summer;
 * Cool · Medium · Light → Light Summer; Warm · Low · Soft → Soft Autumn;
 * Warm · Medium · Warm chroma (clarity medium) → Warm Autumn; Warm · High · Deep → Deep Autumn;
 * Warm · Light contrast · Clear → Light Spring; Warm · Medium · Clear → Clear Spring;
 * Neutral · Medium · Soft → Soft Summer or Soft Autumn (hue split). Warm/cool and olive
 * otherwise follow routing + fallbacks so keys stay in this set.
 */
export const SEASON_KEYS = [
  "light_spring",
  "clear_spring",
  "light_summer",
  "soft_summer",
  "warm_autumn",
  "deep_autumn",
  "soft_autumn",
  "cool_winter",
  "deep_winter",
  "clear_winter",
] as const;

export type SeasonKey = (typeof SEASON_KEYS)[number];

/** Above this avg skin+hair saturation, high-contrast cool reads as Clear + bright (Clear Winter); otherwise Cool Winter. */
const WINTER_BRIGHT_CHROMA = 0.38;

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

function hueTowardWarm(skin: RGB): boolean {
  const h = rgbToHsl(skin).h;
  return (h >= 15 && h <= 110) || h >= 300;
}

function chromaSkinHair(skin: RGB, hair: RGB): number {
  return (hslSaturation(skin) + hslSaturation(hair)) / 2;
}

/**
 * Routing for table rows that are not "Neutral / Medium / Soft":
 * warm & cool stay fixed; neutral & olive follow skin hue toward warm vs cool families.
 */
function undertoneFamilyForRouting(undertone: Undertone, skin: RGB): "cool" | "warm" {
  if (undertone === "cool") return "cool";
  if (undertone === "warm") return "warm";
  return hueTowardWarm(skin) ? "warm" : "cool";
}

/**
 * Neutral | Medium | Soft → Soft Summer / Soft Autumn (split via hue).
 * Olive + same metrics uses the same split so results stay inside the table.
 */
function neutralSoftSplitSeason(skin: RGB): "soft_summer" | "soft_autumn" {
  return hueTowardWarm(skin) ? "soft_autumn" : "soft_summer";
}

function classifyCool(
  m: ClassifierMetrics,
  skin: RGB,
  hair: RGB,
): SeasonKey {
  const chroma = chromaSkinHair(skin, hair);

  if (m.contrast === "high" && m.clarity === "clear") {
    return chroma >= WINTER_BRIGHT_CHROMA ? "clear_winter" : "cool_winter";
  }
  if (m.contrast === "medium" && m.depth === "deep") {
    return "deep_winter";
  }
  if (m.contrast === "low" && m.clarity === "soft") {
    return "soft_summer";
  }
  if (m.contrast === "medium" && m.depth === "light") {
    return "light_summer";
  }

  if (m.contrast === "low") return "soft_summer";
  if (m.depth === "light") return "light_summer";
  if (m.depth === "deep") return "deep_winter";
  if (m.clarity === "soft") return "soft_summer";
  if (m.clarity === "clear") {
    return chroma >= WINTER_BRIGHT_CHROMA ? "clear_winter" : "cool_winter";
  }
  return "soft_summer";
}

function classifyWarm(m: ClassifierMetrics): SeasonKey {
  if (m.contrast === "low" && m.clarity === "soft") {
    return "soft_autumn";
  }
  if (m.contrast === "high" && m.depth === "deep") {
    return "deep_autumn";
  }
  // Warm | Light | Clear — "Light" contrast maps to low spread vs hair/eyes
  if (m.contrast === "low" && m.clarity === "clear") {
    return "light_spring";
  }
  if (m.contrast === "medium" && m.clarity === "clear") {
    return "clear_spring";
  }
  if (m.contrast === "medium" && m.clarity === "medium") {
    return "warm_autumn";
  }

  if (m.clarity === "soft") return "soft_autumn";
  if (m.depth === "deep" && m.contrast === "high") return "deep_autumn";
  if (m.clarity === "clear") return "clear_spring";
  if (m.depth === "light") return "light_spring";
  return "warm_autumn";
}

function classifyFromTable(
  skin: RGB,
  hair: RGB,
  m: ClassifierMetrics,
): SeasonKey {
  if (m.undertone === "neutral" && m.contrast === "medium" && m.clarity === "soft") {
    return neutralSoftSplitSeason(skin);
  }

  const family = undertoneFamilyForRouting(m.undertone, skin);
  return family === "cool" ? classifyCool(m, skin, hair) : classifyWarm(m);
}

/** Score how well metrics + sample align with a season (for ranking / confidence margin only). */
function seasonFitScore(
  key: SeasonKey,
  m: ClassifierMetrics,
  skin: RGB,
  hair: RGB,
): number {
  const chroma = chromaSkinHair(skin, hair);
  const family = undertoneFamilyForRouting(m.undertone, skin);
  let s = 0;
  const bump = (n: number) => {
    s += n;
  };

  const isNeutralSoft =
    m.undertone === "neutral" && m.contrast === "medium" && m.clarity === "soft";
  const softMutedSide = isNeutralSoft
    ? hueTowardWarm(skin)
      ? "soft_autumn"
      : "soft_summer"
    : null;

  switch (key) {
    case "cool_winter":
      bump(family === "cool" ? 3 : -2);
      bump(m.contrast === "high" ? 2 : 0);
      bump(m.clarity === "clear" ? 2 : 0);
      bump(chroma < WINTER_BRIGHT_CHROMA ? 2 : -1);
      break;
    case "clear_winter":
      bump(family === "cool" ? 3 : -2);
      bump(m.contrast === "high" ? 2 : 0);
      bump(m.clarity === "clear" ? 2 : 0);
      bump(chroma >= WINTER_BRIGHT_CHROMA ? 2 : -1);
      break;
    case "deep_winter":
      bump(family === "cool" ? 3 : -2);
      bump(m.contrast === "medium" ? 2 : 0);
      bump(m.depth === "deep" ? 2 : 0);
      break;
    case "light_summer":
      bump(family === "cool" ? 3 : -2);
      bump(m.contrast === "medium" ? 2 : 0);
      bump(m.depth === "light" ? 2 : 0);
      break;
    case "soft_summer":
      if (softMutedSide === "soft_summer") bump(6);
      else {
        bump(family === "cool" ? 2 : -1);
        bump(m.contrast === "low" ? 2 : 0);
        bump(m.clarity === "soft" ? 2 : 0);
      }
      break;
    case "light_spring":
      bump(family === "warm" ? 3 : -2);
      bump(m.contrast === "low" ? 2 : 0);
      bump(m.clarity === "clear" ? 2 : 0);
      bump(m.depth === "light" ? 1 : 0);
      break;
    case "clear_spring":
      bump(family === "warm" ? 3 : -2);
      bump(m.contrast === "medium" ? 2 : 0);
      bump(m.clarity === "clear" ? 2 : 0);
      break;
    case "warm_autumn":
      bump(family === "warm" ? 3 : -2);
      bump(m.contrast === "medium" ? 2 : 0);
      bump(m.clarity === "medium" ? 2 : 0);
      break;
    case "deep_autumn":
      bump(family === "warm" ? 3 : -2);
      bump(m.contrast === "high" ? 2 : 0);
      bump(m.depth === "deep" ? 2 : 0);
      break;
    case "soft_autumn":
      if (softMutedSide === "soft_autumn") bump(6);
      else {
        bump(family === "warm" ? 2 : -1);
        bump(m.contrast === "low" ? 2 : 0);
        bump(m.clarity === "soft" ? 2 : 0);
      }
      break;
    default:
      break;
  }

  return s;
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
  const seasonKey = classifyFromTable(skin, hair, metrics);

  const scores = {} as Record<SeasonKey, number>;
  for (const key of SEASON_KEYS) {
    scores[key] = seasonFitScore(key, metrics, skin, hair);
  }
  // Table pick must rank first for confidence margin (fit scores are approximate).
  const maxRaw = Math.max(...SEASON_KEYS.map((k) => scores[k]));
  scores[seasonKey] = Math.max(scores[seasonKey] ?? 0, maxRaw + 1);

  const distances = {} as Record<SeasonKey, number>;
  for (const key of SEASON_KEYS) {
    distances[key] = 1 / (1 + Math.max(0, scores[key]));
  }

  const sorted = SEASON_KEYS.map((key) => ({
    key,
    distance: distances[key],
  })).sort((a, b) => a.distance - b.distance);

  return { seasonKey, metrics, distances, sorted };
}
