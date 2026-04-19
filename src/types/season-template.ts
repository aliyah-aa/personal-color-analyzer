/**
 * JSON schema for preset PDF / UI content per season (10 flow types).
 * Each file in `src/data/season-templates/*.json` should satisfy this shape.
 */
export type SeasonTemplatePaletteEntry = {
  name: string;
  hex: string;
};

export type SeasonTemplate = {
  /** Stable id matching classifier output, e.g. `light_spring` */
  id: string;
  /** Human-readable season name */
  displayName: string;
  /** Short positioning line for cover / hero */
  tagline: string;
  palette: {
    clothing: SeasonTemplatePaletteEntry[];
    makeup: SeasonTemplatePaletteEntry[];
    neutrals: SeasonTemplatePaletteEntry[];
  };
  jewelry: string[];
  stylingTips: string[];
  avoid: string[];
  /** Shown near results to build trust in the deterministic method */
  trustNote: string;
};
