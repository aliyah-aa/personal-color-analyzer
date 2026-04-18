import "server-only";

/**
 * All OpenAI API access lives in this file. `server-only` ensures this module
 * cannot be imported from Client Components or other client bundles.
 */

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

/** Vercel/UI copy-paste sometimes adds wrapping quotes or stray whitespace. */
function normalizeEnvSecret(value: string | undefined): string {
  let s = (value ?? "").trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

function openAiErrorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object" && "error" in body) {
    const err = (body as { error?: { message?: string } }).error;
    if (err?.message) return err.message;
  }
  if (typeof body === "string" && body.length > 0 && body.length < 500) {
    return body;
  }
  return `HTTP ${status}`;
}

export type PortraitOpenAiResult =
  | { ok: true; analysis: Record<string, unknown> }
  | {
      ok: false;
      kind: "openai_http";
      message: string;
      detail: unknown;
      status: number;
    }
  | { ok: false; kind: "missing_key" }
  | { ok: false; kind: "parse"; message: string; raw?: string };

/**
 * Calls OpenAI Chat Completions with vision. Uses OPENAI_API_KEY (server env only).
 */
export async function analyzePortraitWithOpenAI(
  dataUrl: string
): Promise<PortraitOpenAiResult> {
  const apiKey = normalizeEnvSecret(process.env.OPENAI_API_KEY);
  if (!apiKey) {
    return { ok: false, kind: "missing_key" };
  }

  const orgId = normalizeEnvSecret(
    process.env.OPENAI_ORG_ID ?? process.env.OPENAI_ORGANIZATION
  );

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

  const openaiHeaders: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  if (orgId) {
    openaiHeaders["OpenAI-Organization"] = orgId;
  }

  const openaiRes = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: openaiHeaders,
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
    const reason = openAiErrorMessage(detail, openaiRes.status);
    console.error("[openai-analyze] OpenAI error", {
      status: openaiRes.status,
      reason,
    });
    return {
      ok: false,
      kind: "openai_http",
      message: `OpenAI request failed: ${reason}`,
      detail,
      status: openaiRes.status,
    };
  }

  let parsed: {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    return {
      ok: false,
      kind: "parse",
      message: "Invalid response from OpenAI.",
    };
  }

  const text = parsed.choices?.[0]?.message?.content?.trim();
  if (!text) {
    return {
      ok: false,
      kind: "parse",
      message: "Empty analysis from model.",
    };
  }

  try {
    const analysis = JSON.parse(text) as Record<string, unknown>;
    return { ok: true, analysis };
  } catch {
    return {
      ok: false,
      kind: "parse",
      message: "Model did not return valid JSON.",
      raw: text,
    };
  }
}
