import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const MAX_BYTES = 10 * 1024 * 1024;

const ANALYSIS_JSON_SCHEMA = `{
  "undertone": "warm" | "cool" | "neutral",
  "undertoneRationale": string,
  "contrast": "low" | "medium" | "high",
  "contrastRationale": string,
  "seasonalType": "Spring" | "Summer" | "Autumn" | "Winter",
  "seasonNotes": string,
  "confidence": "low" | "medium" | "high",
  "bestColors": string[],
  "makeupRecommendations": string[],
  "colorsToAvoid": string[]
}`;

export async function POST(request: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Server misconfiguration: OPENAI_API_KEY is missing or empty. Set OPENAI_API_KEY in .env.local (see https://platform.openai.com/api-keys), then restart the dev server.",
      },
      { status: 500 }
    );
  }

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

  const userPrompt = `Analyze this portrait for personal color / seasonal typing.

Assess:
1. Skin undertone (warm, cool, or neutral) from visible skin in natural-looking areas.
2. Overall contrast between hair, skin, and eyes (low, medium, or high).
3. A classic 4-season type (Spring, Summer, Autumn, or Winter) that best fits the combination of undertone, contrast, and depth.
4. List 6–10 specific best colors for clothing and accessories (name each color; you may include a hex code in parentheses when helpful).
5. List 4–8 concise makeup recommendations tailored to this season (e.g. lip, cheek, eyeshadow direction).
6. List 4–8 colors or color families to avoid and briefly why in the color name when space allows.

Respond with ONLY a JSON object matching this exact shape (no markdown, no code fences):
${ANALYSIS_JSON_SCHEMA}`;

  const openaiRes = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o",
      max_tokens: 800,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You are an expert color analyst. Be concise and evidence-based. If the face or skin is not clearly visible, set confidence to low and explain in seasonNotes. Always include bestColors, makeupRecommendations, and colorsToAvoid as arrays of strings (never omit these keys). Output valid JSON only.",
        },
        {
          role: "user",
          content: [
            { type: "text", text: userPrompt },
            {
              type: "image_url",
              image_url: { url: dataUrl, detail: "high" },
            },
          ],
        },
      ],
    }),
  });

  const raw = await openaiRes.text();
  if (!openaiRes.ok) {
    let detail: unknown;
    try {
      detail = JSON.parse(raw);
    } catch {
      detail = raw;
    }
    return NextResponse.json(
      { error: "OpenAI request failed.", detail },
      { status: 502 }
    );
  }

  let parsed: {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    return NextResponse.json(
      { error: "Invalid response from OpenAI." },
      { status: 502 }
    );
  }

  const text = parsed.choices?.[0]?.message?.content?.trim();
  if (!text) {
    return NextResponse.json(
      { error: "Empty analysis from model." },
      { status: 502 }
    );
  }

  let analysis: Record<string, unknown>;
  try {
    analysis = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Model did not return valid JSON.", raw: text },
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
    analysis,
  });
}
