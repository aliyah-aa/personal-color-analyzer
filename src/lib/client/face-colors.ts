"use client";

import { load as loadBlazeFace } from "@tensorflow-models/blazeface";
import * as tf from "@tensorflow/tfjs";
import { rgbToHex, type RGB } from "@/lib/color-math";

async function ensureTfBackend(): Promise<void> {
  try {
    await tf.setBackend("webgl");
  } catch {
    try {
      await tf.setBackend("cpu");
    } catch {
      /* wasm fallback may load lazily */
    }
  }
  await tf.ready();
}

export type FaceColorSample = {
  skinHex: string;
  hairHex: string;
  eyeHex: string;
  faceScore: number | null;
  samplingMode: "face_regions" | "fallback_center";
};

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = src;
  });
}

function sampleDisk(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  r: number,
): RGB | null {
  const r2 = r * r;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let n = 0;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(width - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(height - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > r2) continue;
      const i = (y * width + x) * 4;
      const a = data[i + 3];
      if (a < 8) continue;
      sr += data[i];
      sg += data[i + 1];
      sb += data[i + 2];
      n++;
    }
  }
  if (n < 4) return null;
  return { r: sr / n, g: sg / n, b: sb / n };
}

function sampleRectMean(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): RGB | null {
  const xa = Math.max(0, Math.floor(x0));
  const ya = Math.max(0, Math.floor(y0));
  const xb = Math.min(width - 1, Math.ceil(x1));
  const yb = Math.min(height - 1, Math.ceil(y1));
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let n = 0;
  for (let y = ya; y <= yb; y += 2) {
    for (let x = xa; x <= xb; x += 2) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 8) continue;
      sr += data[i];
      sg += data[i + 1];
      sb += data[i + 2];
      n++;
    }
  }
  if (n < 4) return null;
  return { r: sr / n, g: sg / n, b: sb / n };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/**
 * BlazeFace in-browser → cheek / forehead skin average, hair strip above face, eye band.
 * Falls back to center-oval sampling if the model fails or finds no face.
 */
export async function sampleFaceColorsFromPreview(
  previewObjectUrl: string,
): Promise<FaceColorSample> {
  await ensureTfBackend();

  const img = await loadImageElement(previewObjectUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w < 32 || h < 32) {
    throw new Error("Image too small.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unsupported.");
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  let x0 = w * 0.25;
  let y0 = h * 0.18;
  let bw = w * 0.5;
  let bh = h * 0.52;
  let faceScore: number | null = null;
  let mode: FaceColorSample["samplingMode"] = "fallback_center";

  try {
    const model = await loadBlazeFace();
    const faces = await model.estimateFaces(img, false);
    if (faces.length > 0) {
      const f = faces[0] as unknown as {
        topLeft: [number, number];
        bottomRight: [number, number];
        probability?: number;
      };
      const tl = f.topLeft;
      const br = f.bottomRight;
      x0 = tl[0];
      y0 = tl[1];
      bw = Math.max(24, br[0] - tl[0]);
      bh = Math.max(24, br[1] - tl[1]);
      faceScore = typeof f.probability === "number" ? f.probability : 0.85;
      mode = "face_regions";
    }
  } catch {
    mode = "fallback_center";
  }

  const rSkin = Math.max(6, Math.min(bw, bh) * 0.08);
  const cheekL = sampleDisk(data, w, h, x0 + bw * 0.35, y0 + bh * 0.55, rSkin);
  const cheekR = sampleDisk(data, w, h, x0 + bw * 0.65, y0 + bh * 0.55, rSkin);
  const forehead = sampleDisk(data, w, h, x0 + bw * 0.5, y0 + bh * 0.32, rSkin * 0.85);

  const skinParts = [cheekL, cheekR, forehead].filter(Boolean) as RGB[];
  let skin: RGB =
    skinParts.length > 0
      ? {
          r: skinParts.reduce((s, p) => s + p.r, 0) / skinParts.length,
          g: skinParts.reduce((s, p) => s + p.g, 0) / skinParts.length,
          b: skinParts.reduce((s, p) => s + p.b, 0) / skinParts.length,
        }
      : { r: 200, g: 170, b: 150 };

  const hairTop = y0 - bh * 0.38;
  const hair = sampleRectMean(
    data,
    w,
    h,
    x0 - bw * 0.05,
    hairTop,
    x0 + bw * 1.05,
    y0 + bh * 0.12,
  );

  const eyeBand = sampleRectMean(
    data,
    w,
    h,
    x0 + bw * 0.28,
    y0 + bh * 0.33,
    x0 + bw * 0.72,
    y0 + bh * 0.48,
  );

  let hairRgb = hair ?? sampleRectMean(data, w, h, w * 0.2, 0, w * 0.8, h * 0.22);
  let eyeRgb = eyeBand ?? sampleDisk(data, w, h, x0 + bw * 0.5, y0 + bh * 0.4, rSkin * 0.6);

  if (!hairRgb) {
    hairRgb = { r: skin.r * 0.35, g: skin.g * 0.3, b: skin.b * 0.28 };
  }
  if (!eyeRgb) {
    eyeRgb = { r: skin.r * 0.45, g: skin.g * 0.5, b: skin.b * 0.42 };
  }

  skin = {
    r: clamp(skin.r, 0, 255),
    g: clamp(skin.g, 0, 255),
    b: clamp(skin.b, 0, 255),
  };

  return {
    skinHex: rgbToHex(skin),
    hairHex: rgbToHex({
      r: clamp(hairRgb.r, 0, 255),
      g: clamp(hairRgb.g, 0, 255),
      b: clamp(hairRgb.b, 0, 255),
    }),
    eyeHex: rgbToHex({
      r: clamp(eyeRgb.r, 0, 255),
      g: clamp(eyeRgb.g, 0, 255),
      b: clamp(eyeRgb.b, 0, 255),
    }),
    faceScore,
    samplingMode: mode,
  };
}
