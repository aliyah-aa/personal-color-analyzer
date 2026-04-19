import "server-only";

import type { SamplingMode } from "@/lib/analysis-confidence";
import { buildDeterministicAnalysis } from "@/lib/build-analysis-result";
import type { AnalysisResult } from "@/types/analysis";

const HEX = /^#[0-9A-F]{6}$/;

export type CompactAnalysis = {
  skinHex: string;
  hairHex: string;
  eyeHex: string;
  faceScore: number | null;
  samplingMode: SamplingMode;
};

function normalizeHex(raw: string): string | null {
  const s = raw.trim().toUpperCase();
  const withHash = s.startsWith("#") ? s : `#${s}`;
  if (!HEX.test(withHash)) return null;
  return withHash;
}

export function compactFromAnalysisResult(a: AnalysisResult): CompactAnalysis | null {
  const skinHex = normalizeHex(typeof a.skinHex === "string" ? a.skinHex : "");
  const hairHex = normalizeHex(typeof a.hairHex === "string" ? a.hairHex : "");
  const eyeHex = normalizeHex(typeof a.eyeHex === "string" ? a.eyeHex : "");
  if (!skinHex || !hairHex || !eyeHex) return null;

  let faceScore: number | null = null;
  if (a.faceScore !== undefined && a.faceScore !== null) {
    const n = Number(a.faceScore);
    if (Number.isFinite(n) && n >= 0 && n <= 1) faceScore = n;
  }

  let samplingMode: SamplingMode = "fallback_center";
  if (a.samplingMode === "face_regions" || a.samplingMode === "fallback_center") {
    samplingMode = a.samplingMode;
  }

  return { skinHex, hairHex, eyeHex, faceScore, samplingMode };
}

export function analysisFromCompact(c: CompactAnalysis): AnalysisResult {
  return buildDeterministicAnalysis({
    skinHex: c.skinHex,
    hairHex: c.hairHex,
    eyeHex: c.eyeHex,
    faceScore: c.faceScore,
    samplingMode: c.samplingMode,
  });
}

export function compactAnalysisToJson(c: CompactAnalysis): string {
  return JSON.stringify(c);
}

/** Stripe metadata values must be ≤500 chars; this payload is typically under 200. */
export function compactAnalysisFromJson(raw: string): CompactAnalysis | null {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o !== "object") return null;
    const skinHex = normalizeHex(typeof o.skinHex === "string" ? o.skinHex : "");
    const hairHex = normalizeHex(typeof o.hairHex === "string" ? o.hairHex : "");
    const eyeHex = normalizeHex(typeof o.eyeHex === "string" ? o.eyeHex : "");
    if (!skinHex || !hairHex || !eyeHex) return null;

    let faceScore: number | null = null;
    if (o.faceScore !== undefined && o.faceScore !== null) {
      const n = Number(o.faceScore);
      if (Number.isFinite(n) && n >= 0 && n <= 1) faceScore = n;
    }

    let samplingMode: SamplingMode = "fallback_center";
    if (o.samplingMode === "face_regions" || o.samplingMode === "fallback_center") {
      samplingMode = o.samplingMode;
    }

    return { skinHex, hairHex, eyeHex, faceScore, samplingMode };
  } catch {
    return null;
  }
}

export function encodeSnapshotBase64Url(c: CompactAnalysis): string {
  return Buffer.from(compactAnalysisToJson(c), "utf8").toString("base64url");
}

export function decodeSnapshotBase64Url(raw: string): CompactAnalysis | null {
  try {
    const json = Buffer.from(raw, "base64url").toString("utf8");
    return compactAnalysisFromJson(json);
  } catch {
    return null;
  }
}
