/**
 * Build a sample style guide PDF for review (run from project root after `npm install`):
 *   npx tsx scripts/generate-example-pdf.ts
 *
 * Writes `scripts/output/<YYYYMMDD, HH-MM - Chromatic-Portrait-....pdf>` (see styleGuidePdfFilename).
 */
import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import type { AnalysisResult } from "../src/types/analysis";
import { buildStyleGuidePdf, styleGuidePdfFilename } from "../src/lib/pdf-guide";

async function main() {
  const fixturePath = join(process.cwd(), "scripts", "fixture-analysis.json");
  const raw = readFileSync(fixturePath, "utf8");
  const analysis = JSON.parse(raw) as AnalysisResult;

  const pdf = await buildStyleGuidePdf(analysis);
  const outDir = join(process.cwd(), "scripts", "output");
  mkdirSync(outDir, { recursive: true });
  const name = styleGuidePdfFilename(analysis);
  const outPath = join(outDir, name);
  writeFileSync(outPath, pdf);
  console.log("Wrote:", outPath);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
