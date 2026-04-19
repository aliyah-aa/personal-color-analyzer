export type AnalysisResult = {
  seasonalType?: string;
  /** Stable id e.g. `light_spring` for template + PDF */
  seasonKey?: string;
  seasonNotes?: string;
  confidence?: string;
  /** 0–100 transparency score (rules + margin), not statistical p-value */
  confidenceScore?: number;
  undertone?: string;
  undertoneRationale?: string;
  contrast?: string;
  contrastRationale?: string;
  depth?: string;
  clarity?: string;
  methodology?: string;
  lightingQuality?: string;
  skinHex?: string;
  hairHex?: string;
  eyeHex?: string;
  bestColors?: unknown;
  makeupRecommendations?: unknown;
  colorsToAvoid?: unknown;
  jewelryGuidance?: string[];
  stylingTips?: string[];
  trustNote?: string;
  samplingMode?: string;
};
