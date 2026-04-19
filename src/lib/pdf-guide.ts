import { PDFDocument, StandardFonts, rgb, type PDFImage } from "pdf-lib";
import type { AnalysisResult } from "@/types/analysis";

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 56;

/** Total PDF pages: cover (1) through closing (12). Footers use this as “Page N of 12”. */
export const STYLE_GUIDE_PDF_PAGE_COUNT = 12;

/** Inner pages — warm off-white */
const PAPER = rgb(0.992, 0.988, 0.982);
/** Cover — slightly deeper soft neutral */
const COVER_PAPER = rgb(0.97, 0.965, 0.958);
const INK = rgb(0.17, 0.15, 0.14);
const GOLD = rgb(0.69, 0.55, 0.38);
const MUTED = rgb(0.44, 0.41, 0.38);
const RULE = rgb(0.88, 0.84, 0.78);

/**
 * pdf-lib StandardFonts only support PDF WinAnsi; Unicode outside Latin-1 (e.g. Δ, ≈, “smart” quotes, en dash) throws.
 */
function pdfSafeText(text: string): string {
  return (
    text
      .replace(/\u0394/g, "Delta")
      .replace(/\u2248/g, "~")
      .replace(/\u2192/g, "->")
      .replace(/[\u2013\u2014\u2015]/g, "-")
      .replace(/\u2012/g, "-")
      .replace(/\u2026/g, "...")
      .replace(/\u2022/g, " * ")
      .replace(/[\u2018\u2019\u201A]/g, "'")
      .replace(/[\u201C\u201D\u201E]/g, '"')
      .replace(/\u00A0/g, " ")
      .replace(/\u00AD/g, "")
      // Remaining BMP chars outside tab/newline/TEXT+Latin-1 -> safe fallback
      .replace(/[^\t\n\r\x20-\x7E\xA0-\xFF]/g, "?")
  );
}

function asLines(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }
  return [];
}

function extractHex(label: string): string | null {
  const match = label.match(/#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\b/);
  return match ? match[0] : null;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  let h = hex.replace("#", "");
  if (h.length === 3) {
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (h.length !== 6) return null;
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return null;
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

function safePdfFilenameSegment(season: string | undefined): string {
  const raw = (season ?? "Personal")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/\.+$/g, "");
  return raw.slice(0, 48) || "Personal";
}

/** Base name for download (no extension), e.g. `Chromatic-Portrait-Cool-Winter`. */
export function styleGuidePdfBaseName(analysis: AnalysisResult): string {
  return `Chromatic-Portrait-${safePdfFilenameSegment(analysis.seasonalType)}`;
}

/**
 * Full download filename: `YYYYMMDD, HH-MM - Chromatic-Portrait-....pdf`
 * Time uses hyphens instead of colons so the name is valid on Windows (`:` is reserved).
 */
export function styleGuidePdfFilename(analysis: AnalysisResult, date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const ymd = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const hm = `${pad(date.getHours())}-${pad(date.getMinutes())}`;
  return `${ymd}, ${hm} - ${styleGuidePdfBaseName(analysis)}.pdf`;
}

async function embedPhotoDataUrl(doc: PDFDocument, dataUrl: string): Promise<PDFImage | null> {
  const trimmed = dataUrl.trim();
  const m = /^data:image\/(png|jpeg|jpg);base64,([\s\S]+)$/i.exec(trimmed);
  if (!m) return null;
  const kind = m[1].toLowerCase();
  const bytes = Buffer.from(m[2].replace(/\s/g, ""), "base64");
  try {
    if (kind === "png") return await doc.embedPng(bytes);
    return await doc.embedJpg(bytes);
  } catch {
    return null;
  }
}

function titleCasePhrase(s: string | undefined): string {
  if (!s?.trim()) return "";
  const t = s.trim();
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

/** e.g. "Bold • Cool • High contrast" — calm, editorial keywords */
function seasonKeywordLine(analysis: AnalysisResult): string {
  const clarityRaw = (analysis.clarity ?? "").toLowerCase();
  const clarity =
    /clear|bright|vivid|high/.test(clarityRaw) ? "Bold" : titleCasePhrase(analysis.clarity) || "Harmonious";
  const undertone = titleCasePhrase(analysis.undertone) || "Balanced";
  let contrast = titleCasePhrase(analysis.contrast) || "Medium contrast";
  if (/high/i.test(contrast)) contrast = "High contrast";
  if (/low|soft/i.test(contrast) && !/high/i.test(contrast)) contrast = "Soft contrast";
  return `${clarity} • ${undertone} • ${contrast}`;
}

const WARDROBE_MAX = 12;
const WARDROBE_TARGET_MIN = 8;

function dedupeSwatches(swatches: ParsedSwatch[]): ParsedSwatch[] {
  const out: ParsedSwatch[] = [];
  const seen = new Set<string>();
  for (const s of swatches) {
    const key = `${s.name}|${s.hex ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

/** Up to 12 colors across two pages: statement + neutrals when both exist; otherwise a balanced split of the combined list. */
function pickWardrobeSwatches(
  statement: ParsedSwatch[],
  neutral: ParsedSwatch[],
): { statement: ParsedSwatch[]; neutral: ParsedSwatch[]; splitOnly: boolean } {
  const combined = dedupeSwatches([...statement, ...neutral]);
  if (combined.length === 0) {
    return { statement: [], neutral: [], splitOnly: false };
  }
  if (statement.length === 0 && neutral.length > 0) {
    const n = Math.min(combined.length, WARDROBE_MAX);
    const mid = Math.ceil(n / 2);
    return {
      statement: combined.slice(0, mid),
      neutral: combined.slice(mid, n),
      splitOnly: true,
    };
  }
  if (neutral.length === 0 && statement.length > 0) {
    const n = Math.min(combined.length, WARDROBE_MAX);
    const mid = Math.ceil(n / 2);
    return {
      statement: combined.slice(0, mid),
      neutral: combined.slice(mid, n),
      splitOnly: true,
    };
  }
  let stmt = statement.slice(0, 7);
  let neu = neutral.slice(0, WARDROBE_MAX - stmt.length);
  if (stmt.length + neu.length < WARDROBE_TARGET_MIN) {
    stmt = statement.slice(0, Math.min(statement.length, WARDROBE_MAX));
    neu = neutral.slice(0, Math.min(neutral.length, WARDROBE_MAX - stmt.length));
  }
  return { statement: stmt, neutral: neu, splitOnly: false };
}

function splitSeasonNotes(seasonNotes?: string): { tagline: string; metricsTail: string } {
  if (!seasonNotes?.trim()) return { tagline: "", metricsTail: "" };
  const idx = seasonNotes.indexOf(" Metrics:");
  if (idx === -1) return { tagline: seasonNotes.trim(), metricsTail: "" };
  return {
    tagline: seasonNotes.slice(0, idx).trim(),
    metricsTail: seasonNotes.slice(idx).trim(),
  };
}

type ParsedSwatch = { name: string; hex: string | null };

function parsePaletteLines(best: unknown): { statement: ParsedSwatch[]; neutrals: ParsedSwatch[] } {
  const lines = asLines(best);
  const statement: ParsedSwatch[] = [];
  const neutrals: ParsedSwatch[] = [];
  for (const line of lines) {
    const hex = extractHex(line);
    const isNeutral = /\bneutrals\b/i.test(line);
    let name = line.replace(/\s*—\s*.+$/, "").trim();
    name = name.replace(/\s*\([^)]*\)\s*$/, "").trim();
    name = name.replace(/\s*#\S+\s*$/i, "").trim();
    const swatch: ParsedSwatch = { name: name || line, hex };
    if (isNeutral) neutrals.push(swatch);
    else statement.push(swatch);
  }
  return { statement, neutrals };
}

function makeupCategory(name: string): "lip" | "blush" | "eye" | "face" | "other" {
  const n = name.toLowerCase();
  if (/\blip\b|rouge|stain/.test(n)) return "lip";
  if (/blush|cheek/.test(n)) return "blush";
  if (/eye|shadow|liner|brow|lash|lid/.test(n)) return "eye";
  if (/highlight|glow|bronzer|contour|sculpt/.test(n)) return "face";
  return "other";
}

function parseMakeupLines(makeup: unknown): { name: string; hex: string | null }[] {
  return asLines(makeup).map((line) => ({
    name: line.replace(/\s*\([^)]*\)\s*$/, "").replace(/\s*#\S+\s*$/i, "").trim() || line,
    hex: extractHex(line),
  }));
}

function finishRecommendation(analysis: AnalysisResult): string {
  const c = (analysis.contrast ?? "").toLowerCase();
  if (c.includes("high"))
    return "Matte or soft-matte skin and lip often read clearest on higher contrast; add a controlled glow on cheekbones or inner corner — not all-over shimmer.";
  if (c.includes("low") || c.includes("soft"))
    return "Satin and soft-glow finishes flatter gentler contrast; reserve full matte for definition points so the look stays dimensional.";
  return "Balance matte definition (brows, liner) with satin or soft luminosity on cheeks and lids so color feels alive, not flat.";
}

function leatherAndPrintsHint(analysis: AnalysisResult, stylingTips: string[]): { prints: string; leather: string } {
  const printsMatch = stylingTips.find((t) => /print|pattern|stripe|check|motif|graphic|floral/i.test(t));
  const undertone = (analysis.undertone ?? "").toLowerCase();
  const prints =
    printsMatch ??
    (undertone.includes("cool")
      ? "Reach for crisp, cool-based patterns and high-contrast graphics rather than dusty, overly blended washes."
      : undertone.includes("warm")
        ? "Warm, sunlit prints and organic motifs echo your undertone; avoid icy, greyed patterns that can look chalky."
        : "Medium-contrast patterns with clear color families read more harmonious than muddy, mixed-temperature mixes.");

  const leather =
    undertone.includes("cool")
      ? "Favor black, cool chocolate, oxblood, and blue-tinted browns over caramel or orange-tan in bags and belts."
      : undertone.includes("warm")
        ? "Camel, cognac, warm brown, and honey leather tones sit more naturally than blue-black or icy grey."
        : "Mid-tone browns and softened neutrals work well; avoid extremes that fight your natural temperature.";

  return { prints, leather };
}

export async function buildStyleGuidePdf(analysis: AnalysisResult): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBody = await doc.embedFont(StandardFonts.TimesRoman);
  const fontBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const fontItalic = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const fontLabel = await doc.embedFont(StandardFonts.Helvetica);

  let watermarkImage: PDFImage | null = null;
  if (analysis.photoDataUrl) {
    watermarkImage = await embedPhotoDataUrl(doc, analysis.photoDataUrl);
  }

  let page = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  /** Lower half only — soft grey-white editorial wash over the portrait */
  const drawWatermark = () => {
    if (!watermarkImage) return;
    const img = watermarkImage;
    const bandBottom = MARGIN;
    const bandTop = PAGE_H / 2 - MARGIN;
    const availH = bandTop - bandBottom;
    const availW = PAGE_W - 2 * MARGIN;
    const iw = img.width;
    const ih = img.height;
    const s = Math.min(availW / iw, availH / ih) * 0.94;
    const dw = iw * s;
    const dh = ih * s;
    const x = (PAGE_W - dw) / 2;
    const yy = bandBottom + (availH - dh) / 2;
    page.drawImage(img, {
      x,
      y: yy,
      width: dw,
      height: dh,
      opacity: 0.16,
    });
    page.drawRectangle({
      x: MARGIN,
      y: bandBottom,
      width: PAGE_W - 2 * MARGIN,
      height: PAGE_H / 2 - 2 * MARGIN,
      color: rgb(0.97, 0.97, 0.97),
      opacity: 0.14,
    });
  };

  const drawPaper = () => {
    page.drawRectangle({
      x: 0,
      y: 0,
      width: PAGE_W,
      height: PAGE_H,
      color: PAPER,
    });
  };

  const drawCoverPaper = () => {
    page.drawRectangle({
      x: 0,
      y: 0,
      width: PAGE_W,
      height: PAGE_H,
      color: COVER_PAPER,
    });
  };

  const newPage = () => {
    page = doc.addPage([PAGE_W, PAGE_H]);
    drawPaper();
    drawWatermark();
    y = PAGE_H - MARGIN;
  };

  const drawInnerFooter = (physicalPageNum: number) => {
    const label = pdfSafeText(`Page ${physicalPageNum} of ${STYLE_GUIDE_PDF_PAGE_COUNT}`);
    const fs = 7.5;
    const tw = fontItalic.widthOfTextAtSize(label, fs);
    page.drawText(label, { x: (PAGE_W - tw) / 2, y: 28, size: fs, font: fontItalic, color: MUTED });
  };

  const finishNumberedPage = (physicalPageNum: number) => {
    drawInnerFooter(physicalPageNum);
    newPage();
  };

  const lineGap = 13;
  const sectionGap = 26;
  const bodySize = 11;
  const maxW = PAGE_W - MARGIN * 2;

  const ensureY = (minFromBottom: number) => {
    if (y < MARGIN + minFromBottom) {
      newPage();
    }
  };

  const drawRule = (width: number, yy: number) => {
    page.drawLine({
      start: { x: MARGIN, y: yy },
      end: { x: MARGIN + width, y: yy },
      thickness: 0.6,
      color: GOLD,
    });
  };

  const drawThinRule = (width: number, yy: number) => {
    page.drawLine({
      start: { x: MARGIN, y: yy },
      end: { x: MARGIN + width, y: yy },
      thickness: 0.35,
      color: RULE,
    });
  };

  const writeWords = (
    text: string,
    size: number,
    font: typeof fontBody,
    color: ReturnType<typeof rgb>,
    lineHeight: number,
  ) => {
    text = pdfSafeText(text);
    const words = text.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const trial = line ? `${line} ${w}` : w;
      const width = font.widthOfTextAtSize(trial, size);
      if (width > maxW && line) {
        ensureY(48);
        page.drawText(line, { x: MARGIN, y, size, font, color });
        y -= lineHeight;
        line = w;
      } else {
        line = trial;
      }
    }
    if (line) {
      ensureY(48);
      page.drawText(line, { x: MARGIN, y, size, font, color });
      y -= lineHeight;
    }
  };

  const writeBody = (text: string) => writeWords(text, bodySize, fontBody, INK, lineGap);

  const writeItalicMuted = (text: string) => writeWords(text, 10, fontItalic, MUTED, lineGap + 1);

  const writeTextBlock = (
    text: string,
    startX: number,
    width: number,
    size: number,
    font: typeof fontBody,
    color: ReturnType<typeof rgb>,
    lineHeight: number,
  ) => {
    text = pdfSafeText(text);
    const words = text.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const trial = line ? `${line} ${w}` : w;
      const tw = font.widthOfTextAtSize(trial, size);
      if (tw > width && line) {
        ensureY(48);
        page.drawText(line, { x: startX, y, size, font, color });
        y -= lineHeight;
        line = w;
      } else {
        line = trial;
      }
    }
    if (line) {
      ensureY(48);
      page.drawText(line, { x: startX, y, size, font, color });
      y -= lineHeight;
    }
  };

  const drawCentered = (text: string, size: number, font: typeof fontBold, color: ReturnType<typeof rgb>, yy: number) => {
    const safe = pdfSafeText(text);
    const tw = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, { x: (PAGE_W - tw) / 2, y: yy, size, font, color });
  };

  const sectionHeader = (kicker: string, title: string) => {
    const k = pdfSafeText(kicker);
    const t = pdfSafeText(title);
    page.drawText(k, {
      x: MARGIN,
      y,
      size: 8,
      font: fontLabel,
      color: GOLD,
    });
    y -= 18;
    page.drawText(t, {
      x: MARGIN,
      y,
      size: 18,
      font: fontBold,
      color: INK,
    });
    y -= 22;
    drawThinRule(maxW, y + 8);
    y -= 22;
  };

  const drawSwatchRow = (label: string, hex: string | null) => {
    ensureY(52);
    let xText = MARGIN;
    if (hex) {
      const c = hexToRgb(hex);
      if (c) {
        const chip = 11;
        page.drawRectangle({
          x: MARGIN,
          y: y - 3,
          width: chip,
          height: chip,
          borderColor: RULE,
          borderWidth: 0.4,
          color: rgb(c.r, c.g, c.b),
        });
        xText = MARGIN + chip + 10;
      }
    }
    const hexBit = hex ? `  ${hex}` : "";
    const line = `${label}${hexBit}`;
    const textW = PAGE_W - MARGIN - xText;
    writeTextBlock(line, xText, textW, bodySize, fontBody, INK, lineGap);
    y -= 4;
  };

  const drawMakeupRow = (item: { name: string; hex: string | null }) => {
    ensureY(52);
    page.drawText(pdfSafeText("·"), { x: MARGIN, y, size: bodySize, font: fontBody, color: GOLD });
    let xText = MARGIN + 12;
    if (item.hex) {
      const c = hexToRgb(item.hex);
      if (c) {
        const chip = 11;
        page.drawRectangle({
          x: xText,
          y: y - 3,
          width: chip,
          height: chip,
          borderColor: RULE,
          borderWidth: 0.4,
          color: rgb(c.r, c.g, c.b),
        });
        xText += chip + 10;
      }
    }
    const hexPart = item.hex ? `  ${item.hex}` : "";
    const line = `${item.name}${hexPart}`;
    writeTextBlock(line, xText, PAGE_W - MARGIN - xText, bodySize, fontBody, INK, lineGap);
    y -= 4;
  };

  // ——— Cover (soft neutral, title only)
  drawCoverPaper();
  drawWatermark();
  y = PAGE_H * 0.58;

  drawCentered("Your Personal Color Guide", 28, fontBold, INK, y);
  y -= 36;
  drawRule(200, y + 10);
  y -= 28;
  drawCentered("Designed for your unique tone", 12, fontItalic, MUTED, y);

  const { tagline: seasonTag, metricsTail } = splitSeasonNotes(analysis.seasonNotes);
  const seasonName = analysis.seasonalType ?? "Your seasonal palette";
  const { statement: statementColors, neutrals: neutralColors } = parsePaletteLines(analysis.bestColors);
  const wardrobePick = pickWardrobeSwatches(statementColors, neutralColors);
  const tips = analysis.stylingTips ?? [];

  // ——— Page 2 — Welcome (expanded + how to use)
  newPage();
  sectionHeader("Start here", "Welcome");
  writeBody("This guide was created specifically for you.");
  y -= 10;
  writeBody(
    "Personal color analysis maps how your skin, hair, and eyes work together — undertone, contrast, and clarity — so clothing, makeup, and metals feel intentional rather than accidental.",
  );
  y -= 8;
  writeBody(
    "Inside you will find your season, why it suits you, wardrobe colors with hex codes, makeup and accessories, what to ease away from, and styling ideas you can reuse season after season.",
  );
  y -= 10;
  writeItalicMuted(
    "How to use this guide: read it once in order, then keep the PDF on your phone when you shop — the swatches and hex codes make matching fabric and cosmetics straightforward.",
  );
  finishNumberedPage(2);

  // ——— Page 3 — Your color season (+ optional seasonKey)
  sectionHeader("Your profile", "Your color season");
  const seasonTitle = pdfSafeText(seasonName);
  page.drawText(seasonTitle, {
    x: MARGIN,
    y,
    size: 20,
    font: fontBold,
    color: INK,
  });
  y -= 28;
  writeItalicMuted(`Keywords: ${seasonKeywordLine(analysis)}`);
  y -= 14;
  if (analysis.seasonKey?.trim()) {
    writeItalicMuted(`Season key: ${analysis.seasonKey.trim().replace(/_/g, " ")}`);
    y -= 12;
  }
  if (seasonTag) {
    writeBody(seasonTag);
  } else {
    writeBody(
      "Your season groups colors that share similar temperature and contrast — a shorthand for a wardrobe and vanity that feel cohesive.",
    );
  }
  y -= 8;
  writeBody(
    "It is a compass, not a cage: the best outfit is always the one that makes you feel like yourself in your own light.",
  );
  finishNumberedPage(3);

  // ——— Page 4 — Why this fits (undertone / contrast + rationales)
  sectionHeader("The logic", "Why this fits you");
  writeItalicMuted("Undertone");
  y -= 8;
  writeBody(
    analysis.undertone
      ? `We read your undertone as ${analysis.undertone.toLowerCase()}. That quietly steers which metals, neutrals, and makeup bases sit most harmoniously next to your skin.`
      : "Undertone is the warmth or coolness beneath the surface of your skin; when your palette aligns with it, everything reads more cohesive.",
  );
  y -= 6;
  if (analysis.undertoneRationale?.trim()) {
    writeItalicMuted(analysis.undertoneRationale.trim());
    y -= 10;
  }
  writeItalicMuted("Contrast");
  y -= 8;
  writeBody(
    analysis.contrast
      ? `The contrast between your hair, skin, and eyes reads as ${analysis.contrast.toLowerCase()}. Outfits at a similar level of contrast keep your features defined without looking harsh or washed out.`
      : "Balancing light and dark in your clothing with your natural contrast keeps the focus on your face.",
  );
  y -= 6;
  if (analysis.contrastRationale?.trim()) {
    writeItalicMuted(analysis.contrastRationale.trim());
    y -= 10;
  }
  writeItalicMuted("Natural harmony");
  y -= 8;
  writeBody(
    seasonTag
      ? `Together, that settles into ${seasonName} — ${seasonTag.charAt(0).toLowerCase() + seasonTag.slice(1)}`
      : `Together, that places you in ${seasonName}: colors tuned to echo what already works in your natural coloring.`,
  );
  finishNumberedPage(4);

  // ——— Page 5 — Atelier notes
  sectionHeader("Atelier notes", "Your analysis in detail");
  writeItalicMuted("Depth, clarity, and how this guide was built.");
  y -= 12;
  if (analysis.depth) {
    writeBody(`Depth (skin lightness): ${analysis.depth}.`);
    y -= 6;
  }
  if (analysis.clarity) {
    writeBody(`Clarity (chroma): ${analysis.clarity}.`);
    y -= 6;
  }
  if (analysis.methodology?.trim()) {
    writeBody(analysis.methodology.trim());
    y -= 8;
  }
  if (metricsTail) {
    writeItalicMuted(metricsTail);
    y -= 8;
  }
  const sessionBits: string[] = [];
  if (analysis.lightingQuality) sessionBits.push(`Lighting: ${analysis.lightingQuality}`);
  if (typeof analysis.confidenceScore === "number") sessionBits.push(`Score: ${analysis.confidenceScore}/100`);
  if (analysis.confidence) sessionBits.push(`Confidence: ${analysis.confidence}`);
  if (analysis.samplingMode) sessionBits.push(`Sampling: ${analysis.samplingMode}`);
  if (sessionBits.length) {
    writeBody(sessionBits.join(" · "));
    y -= 8;
  }
  if (analysis.trustNote?.trim()) {
    writeItalicMuted(analysis.trustNote.trim());
  } else {
    writeBody(
      "This report uses transparent color math and curated season templates — not generative AI. Your photo informs sampling for this session only.",
    );
  }
  finishNumberedPage(5);

  // ——— Page 6 — Statement wardrobe colors
  sectionHeader("Wardrobe", "Statement wardrobe colors");
  if (wardrobePick.splitOnly) {
    writeItalicMuted("Key colors — statement side");
    y -= 8;
    writeBody("Your palette is shown in two parts; these hues carry color near the face (coats, knits, dresses, scarves). Hex codes help match fabric when you shop.");
  } else {
    writeItalicMuted("Signature color");
    y -= 8;
    writeBody(
      "Jackets, knits, dresses, and scarves in these hues. Each line includes a hex code where your analysis provided one.",
    );
  }
  y -= 10;
  if (wardrobePick.statement.length === 0) {
    writeBody("No statement colors were listed; re-run your analysis or refer to your season’s typical accents.");
  } else {
    for (const s of wardrobePick.statement) {
      drawSwatchRow(s.name, s.hex);
    }
  }
  finishNumberedPage(6);

  // ——— Page 7 — Neutrals + styling note
  sectionHeader("Wardrobe", "Neutrals");
  if (wardrobePick.splitOnly) {
    writeItalicMuted("Supporting tones");
    y -= 8;
    writeBody("The second half of your palette — trousers, shirts, tailoring, and quiet layers that balance the previous page.");
  } else {
    writeItalicMuted("Bases and grounding");
    y -= 8;
    writeBody("Coats, trousers, shirts, and layers that let statement colors breathe.");
  }
  y -= 10;
  if (wardrobePick.neutral.length === 0) {
    writeBody("No neutrals were split out; choose greys, browns, ivories, or navies in your season’s undertone family.");
  } else {
    for (const n of wardrobePick.neutral) {
      drawSwatchRow(n.name, n.hex);
    }
  }
  y -= 12;
  writeItalicMuted("Styling note");
  y -= 6;
  writeBody(
    "Try a neutral column (trousers + knit + coat) with one statement piece at the throat or shoulder so color lifts your face without overwhelming the outfit.",
  );
  finishNumberedPage(7);

  // ——— Page 8 — Makeup
  sectionHeader("Vanity", "Makeup palette");
  const makeupParsed = parseMakeupLines(analysis.makeupRecommendations);
  const groupedMakeup = {
    lip: [] as { name: string; hex: string | null }[],
    blush: [] as { name: string; hex: string | null }[],
    eye: [] as { name: string; hex: string | null }[],
    face: [] as { name: string; hex: string | null }[],
    other: [] as { name: string; hex: string | null }[],
  };
  for (const m of makeupParsed) {
    const cat = makeupCategory(m.name);
    if (cat === "lip") groupedMakeup.lip.push(m);
    else if (cat === "blush") groupedMakeup.blush.push(m);
    else if (cat === "eye") groupedMakeup.eye.push(m);
    else if (cat === "face") groupedMakeup.face.push(m);
    else groupedMakeup.other.push(m);
  }
  const emitMakeupSub = (label: string, items: { name: string; hex: string | null }[]) => {
    if (items.length === 0) return;
    writeItalicMuted(label);
    y -= 6;
    for (const item of items) {
      drawMakeupRow(item);
    }
    y -= 8;
  };
  if (makeupParsed.length === 0) {
    writeBody("No makeup notes were captured for this guide.");
  } else {
    emitMakeupSub("Lip shades", groupedMakeup.lip);
    emitMakeupSub("Blush types", groupedMakeup.blush);
    emitMakeupSub("Eyeshadow tones", groupedMakeup.eye);
    emitMakeupSub("Skin finish & sculpt", groupedMakeup.face);
    if (groupedMakeup.other.length) emitMakeupSub("Other notes", groupedMakeup.other);
  }
  y -= 8;
  writeItalicMuted("Finish recommendations");
  y -= 6;
  writeBody(finishRecommendation(analysis));
  finishNumberedPage(8);

  // ——— Page 9 — Jewelry, prints, leather + occasion
  sectionHeader("Details", "Jewelry & accessories");
  const jewelry = analysis.jewelryGuidance ?? [];
  const { prints, leather } = leatherAndPrintsHint(analysis, tips);

  writeItalicMuted("Gold vs. silver & metals");
  y -= 8;
  if (jewelry.length) {
    for (const j of jewelry) {
      ensureY(44);
      page.drawText(pdfSafeText("·"), { x: MARGIN, y, size: bodySize, font: fontBody, color: GOLD });
      writeTextBlock(j, MARGIN + 12, maxW - 12, bodySize, fontBody, INK, lineGap);
      y -= 4;
    }
  } else {
    writeBody(
      "Cool undertones often suit silver and white gold; warm undertones often suit yellow and rose gold — use this as a guide, not a rule.",
    );
  }
  y -= 12;
  writeItalicMuted("Prints");
  y -= 6;
  writeBody(prints);
  y -= 12;
  writeItalicMuted("Leather colors");
  y -= 6;
  writeBody(leather);
  y -= 12;
  writeItalicMuted("Occasion note");
  y -= 6;
  writeBody(
    "For evening, deepen one element — a richer lip, a darker shoe, or a metallic in your metal family — while keeping the overall temperature aligned with this guide.",
  );
  finishNumberedPage(9);

  // ——— Page 10 — Colors to avoid
  sectionHeader("Edit", "What to avoid");
  writeItalicMuted("Colors that dull the complexion");
  y -= 8;
  const avoid = asLines(analysis.colorsToAvoid);
  if (avoid.length === 0) {
    writeBody(
      "Watch for muddy or greyed shades that steal warmth or coolness from your skin — they can read tired even when the silhouette is right.",
    );
  } else {
    for (const a of avoid) {
      ensureY(44);
      page.drawText("-", { x: MARGIN, y, size: bodySize, font: fontBody, color: MUTED });
      writeTextBlock(a, MARGIN + 16, maxW - 16, bodySize, fontBody, INK, lineGap);
      y -= 4;
    }
  }
  y -= 12;
  writeItalicMuted("Harsh contrasts");
  y -= 6;
  writeBody(
    "Very sharp jumps in value or neon beside washed neutrals can overpower your features. Easing the gap usually flatters more.",
  );
  y -= 12;
  writeItalicMuted("“Close but not quite” shades");
  y -= 6;
  writeBody(
    "The almost-right undertone in the right color family is the common pitfall — compare doubtful shades to the hex codes in your wardrobe pages.",
  );
  finishNumberedPage(10);

  // ——— Page 11 — Styling, capsule, sampled tones, season tips
  sectionHeader("Practice", "Styling & capsule wardrobe");
  writeBody(
    "Build from neutrals you love, then add one or two accents from your statement palette — repeat an accent (scarf, shoe, lip) to tie looks together.",
  );
  y -= 8;
  writeBody(
    "A small capsule might include a few tailored neutrals, two colorful toppers, one hero piece, and accessories in your metals — enough rotation without clutter.",
  );
  y -= 12;
  if (analysis.skinHex || analysis.hairHex || analysis.eyeHex) {
    writeItalicMuted("Sampled tones from your session");
    y -= 8;
    if (analysis.skinHex) drawSwatchRow("Skin (sampled)", analysis.skinHex);
    if (analysis.hairHex) drawSwatchRow("Hair (sampled)", analysis.hairHex);
    if (analysis.eyeHex) drawSwatchRow("Eyes (sampled)", analysis.eyeHex);
    y -= 8;
  }
  if (tips.length) {
    writeItalicMuted("Season tips");
    y -= 6;
    for (const t of tips) {
      ensureY(44);
      page.drawText(pdfSafeText("·"), { x: MARGIN, y, size: bodySize, font: fontBody, color: GOLD });
      writeTextBlock(t, MARGIN + 12, maxW - 12, bodySize, fontBody, INK, lineGap);
      y -= 4;
    }
  }
  finishNumberedPage(11);

  // ——— Page 12 — Closing + edition line + footer
  const closingQuote = pdfSafeText("When your colors match you, everything else feels effortless.");
  const quoteSize = 15;
  const quoteY = PAGE_H * 0.5;
  const quoteW = fontItalic.widthOfTextAtSize(closingQuote, quoteSize);
  const decoW = Math.min(220, maxW);
  const decoX = (PAGE_W - decoW) / 2;
  page.drawLine({
    start: { x: decoX, y: quoteY + 36 },
    end: { x: decoX + decoW, y: quoteY + 36 },
    thickness: 0.6,
    color: GOLD,
  });
  page.drawText(closingQuote, {
    x: (PAGE_W - quoteW) / 2,
    y: quoteY,
    size: quoteSize,
    font: fontItalic,
    color: INK,
  });
  y = quoteY - 36;
  page.drawLine({
    start: { x: decoX, y: y + 10 },
    end: { x: decoX + decoW, y: y + 10 },
    thickness: 0.35,
    color: RULE,
  });
  y -= 36;
  writeBody(`${STYLE_GUIDE_PDF_PAGE_COUNT}-page luxury style guide · ${seasonName}`);
  y -= 10;
  writeItalicMuted(
    "For inspiration only — light, lens, and taste all shift how color reads. Wear what feels unmistakably you.",
  );

  drawInnerFooter(12);

  return doc.save();
}
