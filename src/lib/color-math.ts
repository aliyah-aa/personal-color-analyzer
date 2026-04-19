export type RGB = { r: number; g: number; b: number };
export type HSL = { h: number; s: number; l: number };

const HEX_RE = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;

export function parseHex(hex: string): RGB | null {
  const s = hex.trim();
  const m = s.match(HEX_RE);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) {
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  }
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return null;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex(rgb: RGB): string {
  const to = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
  return `#${to(rgb.r)}${to(rgb.g)}${to(rgb.b)}`.toUpperCase();
}

/** HSL: h ∈ [0,360), s,l ∈ [0,1] */
export function rgbToHsl(rgb: RGB): HSL {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  let s = 0;
  if (d > 1e-6) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        break;
      case g:
        h = ((b - r) / d + 2) * 60;
        break;
      default:
        h = ((r - g) / d + 4) * 60;
        break;
    }
  }
  return { h: h % 360, s, l };
}

export type Undertone = "warm" | "cool" | "neutral" | "olive";

/**
 * Rules-based undertone from skin RGB/HSL (deterministic, tunable).
 * Warm: peach/gold bias; cool: pink/rose bias; olive: green/gray influence.
 */
export function inferUndertone(skin: RGB): Undertone {
  const hsl = rgbToHsl(skin);
  const { r, g, b } = skin;
  const sum = r + g + b + 1e-6;
  const rb = (r - b) / sum;

  // Olive / muted green-gray (common on many skin tones)
  if (
    hsl.s < 0.28 &&
    g >= r * 0.92 &&
    g >= b * 0.88 &&
    hsl.h >= 55 &&
    hsl.h <= 150
  ) {
    return "olive";
  }

  // Yellow–peach band reads warm (threshold slightly low so deeper complexions still register warmth)
  if (rb > 0.08 && hsl.h >= 12 && hsl.h <= 88) {
    return "warm";
  }

  // Pink / cool rose (magenta hues wrap near 0)
  if ((hsl.h >= 300 || hsl.h <= 38) && r > g * 0.96 && rb < 0.06) {
    return "cool";
  }

  if (rb < -0.01) return "cool";
  if (rb > 0.06) return "warm";
  return "neutral";
}

export type ContrastLevel = "low" | "medium" | "high";

export function contrastFromLightness(skinL: number, hairL: number, eyeL: number): {
  level: ContrastLevel;
  spread: number;
} {
  const lo = Math.min(skinL, hairL, eyeL);
  const hi = Math.max(skinL, hairL, eyeL);
  const spread = hi - lo;
  let level: ContrastLevel;
  if (spread < 26) level = "low";
  else if (spread > 42) level = "high";
  else level = "medium";
  return { level, spread };
}

export type DepthLevel = "light" | "medium" | "deep";

export function depthFromSkinLightness(skinL: number): DepthLevel {
  if (skinL >= 0.68) return "light";
  if (skinL <= 0.42) return "deep";
  return "medium";
}

/** Chroma / clarity: higher saturation reads more "clear / bright". */
export type ClarityLevel = "soft" | "medium" | "clear";

export function clarityFromSaturation(skinS: number, hairS: number): ClarityLevel {
  const avg = (skinS + hairS) / 2;
  if (avg < 0.22) return "soft";
  if (avg > 0.38) return "clear";
  return "medium";
}

export function hslLightness(rgb: RGB): number {
  return rgbToHsl(rgb).l;
}

export function hslSaturation(rgb: RGB): number {
  return rgbToHsl(rgb).s;
}
