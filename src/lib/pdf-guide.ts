import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { AnalysisResult } from "@/types/analysis";

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 56;

/** Inner pages — warm off-white */
const PAPER = rgb(0.992, 0.988, 0.982);
/** Cover — slightly deeper soft neutral */
const COVER_PAPER = rgb(0.97, 0.965, 0.958);
const INK = rgb(0.17, 0.15, 0.14);
const GOLD = rgb(0.69, 0.55, 0.38);
const MUTED = rgb(0.44, 0.41, 0.38);
const RULE = rgb(0.88, 0.84, 0.78);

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
  const raw = (season ?? "Personal").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-");
  return raw.slice(0, 48) || "Personal";
}

/** Filename fragment for Content-Disposition, e.g. `Cool-Winter-Personal-Color-Guide` */
export function styleGuidePdfBaseName(analysis: AnalysisResult): string {
  return `${safePdfFilenameSegment(analysis.seasonalType)}-Personal-Color-Guide`;
}

function titleCasePhrase(s: string | undefined): string {
  if (!s?.trim()) return "";
  const t = s.trim();
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

/** e.g. "Clear • Cool • High contrast" */
function seasonKeywordLine(analysis: AnalysisResult): string {
  const clarity = titleCasePhrase(analysis.clarity) || "Harmonious";
  const undertone = titleCasePhrase(analysis.undertone) || "Balanced";
  const contrast = titleCasePhrase(analysis.contrast) || "Medium contrast";
  return `${clarity} • ${undertone} • ${contrast}`;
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

  let page = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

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
    y = PAGE_H - MARGIN;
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
    const tw = font.widthOfTextAtSize(text, size);
    page.drawText(text, { x: (PAGE_W - tw) / 2, y: yy, size, font, color });
  };

  const sectionHeader = (kicker: string, title: string) => {
    page.drawText(kicker, {
      x: MARGIN,
      y,
      size: 8,
      font: fontLabel,
      color: GOLD,
    });
    y -= 18;
    page.drawText(title, {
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

  // ——— Cover (soft neutral, title only)
  drawCoverPaper();
  y = PAGE_H * 0.58;

  drawCentered("Your Personal Color Guide", 28, fontBold, INK, y);
  y -= 36;
  drawRule(200, y + 10);
  y -= 28;
  drawCentered("Designed for your unique tone", 12, fontItalic, MUTED, y);
  y = MARGIN + 48;
  const dateStr = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  drawCentered(`Prepared for you · ${dateStr}`, 9, fontItalic, MUTED, y);

  // ——— Page 1 — Welcome
  newPage();
  sectionHeader("Start here", "Welcome");
  writeBody(
    "This guide was created specifically for you. Personal color analysis maps how your skin, hair, and eyes relate — undertone, contrast, and clarity — so you can choose clothing, makeup, and metals that look intentional, not accidental.",
  );
  y -= 8;
  writeBody(
    "Inside, you will find your color season, why it suits you, a curated wardrobe palette with hex codes, makeup direction, jewelry and accessories, what to ease away from, and styling ideas you can reuse season after season.",
  );

  // ——— Page 2 — Your color season
  newPage();
  sectionHeader("Your profile", "Your color season");
  const seasonName = analysis.seasonalType ?? "Your seasonal palette";
  page.drawText(seasonName, {
    x: MARGIN,
    y,
    size: 20,
    font: fontBold,
    color: INK,
  });
  y -= 28;
  writeItalicMuted(seasonKeywordLine(analysis));
  y -= 14;
  const { tagline: seasonTag } = splitSeasonNotes(analysis.seasonNotes);
  if (seasonTag) {
    writeBody(seasonTag);
  } else {
    writeBody(
      "Your season groups colors that share a similar temperature and contrast logic — a shorthand for building a coherent wardrobe and vanity.",
    );
  }

  // ——— Page 3 — Why this fits you
  newPage();
  sectionHeader("The logic", "Why this fits you");
  const ut = analysis.undertone
    ? `We read your undertone as ${analysis.undertone.toLowerCase()}. That steers which metals, neutrals, and makeup bases sit most harmoniously next to your skin — the difference between looking refreshed and looking slightly "off."`
    : "Your undertone describes the hidden warmth or coolness in your skin; aligning palette and metal temperature with it keeps everything cohesive.";
  writeBody(ut);
  y -= 6;
  const ct = analysis.contrast
    ? `Your contrast between hair, skin, and eyes reads as ${analysis.contrast.toLowerCase()}. Dressing in a similar level of contrast keeps your features defined without feeling washed out or overly sharp.`
    : "Balancing outfit contrast with your natural contrast helps your face stay the focal point.";
  writeBody(ct);
  y -= 6;
  const harmony = seasonTag
    ? `Together, that story settles into ${seasonName} — ${seasonTag.charAt(0).toLowerCase() + seasonTag.slice(1)}`
    : `Together, that places you in ${seasonName} — a palette tuned to echo what already works in your natural coloring.`;
  writeBody(harmony.endsWith(".") ? harmony : `${harmony}.`);

  // ——— Page 4 — Best clothing (statement)
  newPage();
  const { statement: statementColors, neutrals: neutralColors } = parsePaletteLines(analysis.bestColors);
  sectionHeader("Wardrobe", "Best clothing colors — statement & signature");
  writeItalicMuted("Use these for jackets, knits, dresses, and pieces you want to read as color.");
  y -= 10;
  if (statementColors.length === 0) {
    writeBody("No statement colors were listed in this session; re-run your analysis or refer to your season’s typical clears and accents.");
    y -= sectionGap * 0.5;
  } else {
    for (const s of statementColors) {
      drawSwatchRow(s.name, s.hex);
    }
    y -= sectionGap * 0.4;
  }

  // ——— Page 5 — Neutrals
  newPage();
  sectionHeader("Wardrobe", "Best clothing colors — neutrals & bases");
  writeItalicMuted("Ground outfits and tailoring with these — shirts, trousers, coats, and quiet layering.");
  y -= 10;
  if (neutralColors.length === 0) {
    writeBody("Neutrals were not split in this export; lean toward your season’s recommended greys, browns, ivories, or navies from the full palette above.");
  } else {
    for (const n of neutralColors) {
      drawSwatchRow(n.name, n.hex);
    }
  }

  // ——— Page 6 — Makeup
  newPage();
  sectionHeader("Vanity", "Makeup palette");
  const makeupParsed = parseMakeupLines(analysis.makeupRecommendations);
  const grouped = { lip: [] as string[], blush: [] as string[], eye: [] as string[], face: [] as string[], other: [] as string[] };
  for (const m of makeupParsed) {
    const cat = makeupCategory(m.name);
    const line = m.hex ? `${m.name}  ${m.hex}` : m.name;
    grouped[cat === "other" ? "other" : cat].push(line);
  }
  const emitSub = (label: string, lines: string[]) => {
    if (lines.length === 0) return;
    writeItalicMuted(label);
    y -= 6;
    for (const line of lines) {
      ensureY(40);
      page.drawText("·", { x: MARGIN, y, size: bodySize, font: fontBody, color: GOLD });
      writeTextBlock(line, MARGIN + 12, maxW - 12, bodySize, fontBody, INK, lineGap);
      y -= 2;
    }
    y -= 8;
  };
  if (makeupParsed.length === 0) {
    writeBody("No makeup notes were captured for this guide.");
  } else {
    emitSub("Lip shades", grouped.lip);
    emitSub("Blush & cheek", grouped.blush);
    emitSub("Eyes & definition", grouped.eye);
    emitSub("Highlight, contour & skin finish", grouped.face);
    if (grouped.other.length) emitSub("Suggested shades", grouped.other);
  }
  y -= 6;
  writeItalicMuted("Finish & texture");
  y -= 6;
  writeBody(finishRecommendation(analysis));

  // ——— Page 7 — Jewelry & accessories
  newPage();
  sectionHeader("Details", "Jewelry & accessories");
  const jewelry = analysis.jewelryGuidance ?? [];
  const tips = analysis.stylingTips ?? [];
  const { prints, leather } = leatherAndPrintsHint(analysis, tips);

  writeItalicMuted("Gold vs silver & metals");
  y -= 6;
  if (jewelry.length) {
    for (const j of jewelry) {
      ensureY(44);
      page.drawText("·", { x: MARGIN, y, size: bodySize, font: fontBody, color: GOLD });
      writeTextBlock(j, MARGIN + 12, maxW - 12, bodySize, fontBody, INK, lineGap);
      y -= 4;
    }
  } else {
    writeBody("Preset jewelry notes were not attached; favor metals that match your undertone — cool seasons often suit silver and white gold; warm seasons often suit yellow and rose gold.");
  }
  y -= 10;
  writeItalicMuted("Prints & patterns");
  y -= 6;
  writeBody(prints);
  y -= 10;
  writeItalicMuted("Leather & everyday accessories");
  y -= 6;
  writeBody(leather);

  // ——— Page 8 — What to avoid
  newPage();
  sectionHeader("Edit", "What to avoid");
  writeItalicMuted("Not forbidden — simply less flattering when worn large beside your complexion, or when contrast feels harsh.");
  y -= 10;
  const avoid = asLines(analysis.colorsToAvoid);
  if (avoid.length === 0) {
    writeBody("Nothing was singled out; watch for colors that dull your skin, flatten your eyes, or create a jarring jump next to your natural contrast.");
  } else {
    for (const a of avoid) {
      ensureY(44);
      page.drawText("—", { x: MARGIN, y, size: bodySize, font: fontBody, color: MUTED });
      writeTextBlock(a, MARGIN + 16, maxW - 16, bodySize, fontBody, INK, lineGap);
      y -= 4;
    }
    y -= 6;
    writeBody(
      "Also steer clear of “close but not quite” shades — the almost-right peach, grey, or red that shares your season’s family but sits on the wrong undertone.",
    );
  }

  // ——— Page 9 — Styling tips
  newPage();
  sectionHeader("Practice", "Styling tips");
  writeBody(
    "Build outfits from a neutral base, then add one or two accents from your statement palette. Repeat an accent (scarf, shoe, lip) to tie separate pieces into one story.",
  );
  y -= 6;
  writeBody(
    "Mixing neutrals from your guide with bolder hues keeps everyday dressing simple; save the brightest notes for where you want focus — usually upper body and face.",
  );
  y -= 6;
  writeBody(
    "For a capsule: a few tailored neutrals, two statement toppers, one hero dress or suit, and accessories in your metals — enough to rotate through seasons without clutter.",
  );
  y -= 12;
  if (tips.length) {
    writeItalicMuted("Season notes");
    y -= 6;
    for (const t of tips) {
      ensureY(44);
      page.drawText("·", { x: MARGIN, y, size: bodySize, font: fontBody, color: GOLD });
      writeTextBlock(t, MARGIN + 12, maxW - 12, bodySize, fontBody, INK, lineGap);
      y -= 4;
    }
  }

  // ——— Final page — Confidence close
  newPage();
  const closingQuote = "When your colors match you, everything else feels effortless.";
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
  y = quoteY - 32;
  page.drawLine({
    start: { x: decoX, y: y + 10 },
    end: { x: decoX + decoW, y: y + 10 },
    thickness: 0.35,
    color: RULE,
  });
  y -= 36;
  writeItalicMuted(
    "This guide is for inspiration. Lighting, camera, and taste all influence how color reads — use what resonates, and wear what makes you feel unmistakably yourself.",
  );

  return doc.save();
}
