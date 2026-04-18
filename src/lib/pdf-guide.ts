import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { AnalysisResult } from "@/types/analysis";

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 56;

const PAPER = rgb(0.992, 0.988, 0.982);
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

/** Filename fragment for Content-Disposition, e.g. `Spring-Personal-Color-Edit` */
export function styleGuidePdfBaseName(analysis: AnalysisResult): string {
  return `${safePdfFilenameSegment(analysis.seasonalType)}-Personal-Color-Edit`;
}

function editorialIntro(analysis: AnalysisResult): string {
  const season = analysis.seasonalType ?? "your palette";
  let extra = "";
  if (analysis.undertone && analysis.contrast) {
    extra = ` Your features suggest a ${analysis.undertone.toLowerCase()} undertone and ${analysis.contrast.toLowerCase()} contrast between hair, skin, and eyes.`;
  } else if (analysis.undertone) {
    extra = ` Your features suggest a ${analysis.undertone.toLowerCase()} undertone.`;
  } else if (analysis.contrast) {
    extra = ` Your features suggest ${analysis.contrast.toLowerCase()} contrast between hair, skin, and eyes.`;
  }
  return (
    `This private edit distills what reads most harmonious on you — the ${season} story — into a wardrobe and vanity brief you may return to whenever you dress or refine your look.${extra} ` +
    `Consider it a quiet reference: refined, personal, and intended to evolve with your taste and the seasons of your life.`
  );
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

  const newPage = () => {
    page = doc.addPage([PAGE_W, PAGE_H]);
    drawPaper();
    y = PAGE_H - MARGIN;
  };

  drawPaper();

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

  const writeItalicMuted = (text: string) =>
    writeWords(text, 10, fontItalic, MUTED, lineGap + 1);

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

  // ——— Cover
  page.drawText("Private style edit", {
    x: MARGIN,
    y,
    size: 8,
    font: fontLabel,
    color: GOLD,
  });
  y -= 20;

  page.drawText("Your Personal Color Edit", {
    x: MARGIN,
    y,
    size: 26,
    font: fontBold,
    color: INK,
  });
  y -= 34;

  drawRule(Math.min(220, maxW), y + 8);
  y -= 28;

  const seasonTitle = analysis.seasonalType ?? "Seasonal palette";
  page.drawText(seasonTitle, {
    x: MARGIN,
    y,
    size: 20,
    font: fontBold,
    color: INK,
  });
  y -= 36;

  const dateStr = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  writeItalicMuted(`Prepared for you · ${dateStr}`);
  y -= sectionGap;

  writeBody(editorialIntro(analysis));
  y -= sectionGap;

  if (analysis.seasonNotes) {
    ensureY(100);
    writeItalicMuted("Curator's note");
    y -= 6;
    writeBody(analysis.seasonNotes);
    y -= sectionGap;
  }

  // ——— I. Season
  ensureY(120);
  page.drawText("I", {
    x: MARGIN,
    y,
    size: 9,
    font: fontLabel,
    color: GOLD,
  });
  page.drawText("Your color season", {
    x: MARGIN + 18,
    y,
    size: 14,
    font: fontBold,
    color: INK,
  });
  y -= 22;
  drawThinRule(maxW, y + 10);
  y -= sectionGap * 0.6;

  const conf =
    analysis.confidence && analysis.confidence.length
      ? `Assessment confidence is ${analysis.confidence.toLowerCase()}, based on the portrait provided.`
      : "This reading reflects the portrait and lighting supplied at the time of analysis.";
  writeBody(conf);
  y -= sectionGap;

  // ——— II. Wardrobe
  ensureY(160);
  page.drawText("II", {
    x: MARGIN,
    y,
    size: 9,
    font: fontLabel,
    color: GOLD,
  });
  page.drawText("The wardrobe palette", {
    x: MARGIN + 22,
    y,
    size: 14,
    font: fontBold,
    color: INK,
  });
  y -= 22;
  drawThinRule(maxW, y + 10);
  y -= 18;

  writeItalicMuted(
    "These hues sit most graciously near the face — in tailoring, knits, silk, and accents.",
  );
  y -= 12;

  const best = asLines(analysis.bestColors);
  if (best.length === 0) {
    writeBody("No specific colors were captured in this session; consider re-running your analysis.");
    y -= sectionGap;
  } else {
    for (const line of best) {
      ensureY(56);
      const hex = extractHex(line);
      let xText = MARGIN;
      if (hex) {
        const c = hexToRgb(hex);
        if (c) {
          const chip = 10;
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
      const text = hex ? line.replace(/\s*#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\b/i, "").trim() : line;
      const textW = PAGE_W - MARGIN - xText;
      writeTextBlock(text, xText, textW, bodySize, fontBody, INK, lineGap);
      y -= 4;
    }
    y -= sectionGap * 0.5;
  }

  // ——— III. Makeup
  ensureY(160);
  page.drawText("III", {
    x: MARGIN,
    y,
    size: 9,
    font: fontLabel,
    color: GOLD,
  });
  page.drawText("The vanity edit", {
    x: MARGIN + 24,
    y,
    size: 14,
    font: fontBold,
    color: INK,
  });
  y -= 22;
  drawThinRule(maxW, y + 10);
  y -= 18;

  writeItalicMuted("Makeup as atmosphere: soft structure, intentional color, never louder than you.");
  y -= 12;

  const makeup = asLines(analysis.makeupRecommendations);
  if (makeup.length === 0) {
    writeBody("No vanity notes were listed for this edit.");
  } else {
    for (const m of makeup) {
      ensureY(48);
      page.drawText("·", { x: MARGIN, y, size: bodySize, font: fontBody, color: GOLD });
      writeTextBlock(m, MARGIN + 12, maxW - 12, bodySize, fontBody, INK, lineGap);
      y -= 4;
    }
  }
  y -= sectionGap;

  // ——— IV. Avoid
  ensureY(160);
  page.drawText("IV", {
    x: MARGIN,
    y,
    size: 9,
    font: fontLabel,
    color: GOLD,
  });
  page.drawText("With restraint — colors to set aside", {
    x: MARGIN + 20,
    y,
    size: 14,
    font: fontBold,
    color: INK,
  });
  y -= 22;
  drawThinRule(maxW, y + 10);
  y -= 18;

  writeItalicMuted(
    "Not forbidden — simply less flattering when worn large beside the complexion you carry.",
  );
  y -= 12;

  const avoid = asLines(analysis.colorsToAvoid);
  if (avoid.length === 0) {
    writeBody("None were singled out; trust your mirror when something feels flat or severe.");
  } else {
    for (const a of avoid) {
      ensureY(48);
      page.drawText("—", { x: MARGIN, y, size: bodySize, font: fontBody, color: MUTED });
      writeTextBlock(a, MARGIN + 16, maxW - 16, bodySize, fontBody, INK, lineGap);
      y -= 4;
    }
  }

  y -= sectionGap * 1.2;
  ensureY(80);
  drawRule(Math.min(180, maxW), y + 8);
  y -= 20;
  writeItalicMuted(
    "This guide is for inspiration. Camera, light, and personal preference all influence how color lives on the skin. Wear what makes you feel unmistakably yourself.",
  );

  return doc.save();
}
