import { NextRequest, NextResponse } from "next/server";
import { analyzePortraitWithOpenAI } from "@/lib/openai-analyze";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const MAX_BYTES = 10 * 1024 * 1024;

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid or missing multipart body." },
      { status: 400 }
    );
  }

  const file = formData.get("image");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: 'Expected an image file under the form field "image".' },
      { status: 400 }
    );
  }

  if (!ALLOWED_TYPES.has(file.type)) {
    return NextResponse.json(
      {
        error: "Unsupported image type. Use JPEG, PNG, WebP, or GIF.",
      },
      { status: 400 }
    );
  }

  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Image too large. Maximum size is 10MB." },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const base64 = buffer.toString("base64");
  const dataUrl = `data:${file.type};base64,${base64}`;

  const result = await analyzePortraitWithOpenAI(dataUrl);

  if (!result.ok) {
    if (result.kind === "missing_key") {
      return NextResponse.json(
        {
          error:
            "Server misconfiguration: OPENAI_API_KEY is missing or empty. Add OPENAI_API_KEY in Vercel Project → Settings → Environment Variables (all environments you use), redeploy, or use .env.local locally.",
        },
        { status: 500 }
      );
    }
    if (result.kind === "openai_http") {
      return NextResponse.json(
        { error: result.message, detail: result.detail },
        { status: 502 }
      );
    }
    return NextResponse.json(
      {
        error: result.message,
        ...(result.raw !== undefined ? { raw: result.raw } : {}),
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    image: {
      name: file.name,
      type: file.type,
      sizeBytes: file.size,
    },
    analysis: result.analysis,
  });
}
