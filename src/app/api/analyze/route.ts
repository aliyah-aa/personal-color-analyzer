import { NextRequest, NextResponse } from "next/server";
import { buildDeterministicAnalysis } from "@/lib/build-analysis-result";
import type { SamplingMode } from "@/lib/analysis-confidence";

export const runtime = "nodejs";
export const maxDuration = 30;

const HEX = /^#?[0-9a-fA-F]{6}$/;

function normalizeHex(raw: string): string | null {
  const s = raw.trim();
  const withHash = s.startsWith("#") ? s : `#${s}`;
  if (!HEX.test(withHash)) return null;
  return withHash.toUpperCase();
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Expected JSON: { skinHex, hairHex, eyeHex, faceScore?, samplingMode? }." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const o = body as Record<string, unknown>;
  const skinHex = normalizeHex(typeof o.skinHex === "string" ? o.skinHex : "");
  const hairHex = normalizeHex(typeof o.hairHex === "string" ? o.hairHex : "");
  const eyeHex = normalizeHex(typeof o.eyeHex === "string" ? o.eyeHex : "");

  if (!skinHex || !hairHex || !eyeHex) {
    return NextResponse.json(
      {
        error:
          "Provide skinHex, hairHex, and eyeHex as #RRGGBB (sampled on the client).",
      },
      { status: 400 },
    );
  }

  let faceScore: number | null = null;
  if (o.faceScore !== undefined && o.faceScore !== null) {
    const n = Number(o.faceScore);
    if (!Number.isFinite(n) || n < 0 || n > 1) {
      return NextResponse.json(
        { error: "faceScore must be a number between 0 and 1 when provided." },
        { status: 400 },
      );
    }
    faceScore = n;
  }

  let samplingMode: SamplingMode = "fallback_center";
  if (o.samplingMode === "face_regions" || o.samplingMode === "fallback_center") {
    samplingMode = o.samplingMode;
  }

  let analysis;
  try {
    analysis = buildDeterministicAnalysis({
      skinHex,
      hairHex,
      eyeHex,
      faceScore,
      samplingMode,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Could not build analysis." }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    analysis,
  });
}
