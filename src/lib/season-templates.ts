import "server-only";

import type { SeasonTemplate } from "@/types/season-template";

import clearSpring from "@/data/season-templates/clear_spring.json";
import clearWinter from "@/data/season-templates/clear_winter.json";
import coolSummer from "@/data/season-templates/cool_summer.json";
import coolWinter from "@/data/season-templates/cool_winter.json";
import deepAutumn from "@/data/season-templates/deep_autumn.json";
import deepWinter from "@/data/season-templates/deep_winter.json";
import lightSpring from "@/data/season-templates/light_spring.json";
import lightSummer from "@/data/season-templates/light_summer.json";
import softAutumn from "@/data/season-templates/soft_autumn.json";
import softSummer from "@/data/season-templates/soft_summer.json";
import warmAutumn from "@/data/season-templates/warm_autumn.json";
import warmSpring from "@/data/season-templates/warm_spring.json";

import type { SeasonKey } from "@/lib/season-classifier";

const MAP: Record<SeasonKey, SeasonTemplate> = {
  light_spring: lightSpring as SeasonTemplate,
  warm_spring: warmSpring as SeasonTemplate,
  clear_spring: clearSpring as SeasonTemplate,
  light_summer: lightSummer as SeasonTemplate,
  cool_summer: coolSummer as SeasonTemplate,
  soft_summer: softSummer as SeasonTemplate,
  warm_autumn: warmAutumn as SeasonTemplate,
  deep_autumn: deepAutumn as SeasonTemplate,
  soft_autumn: softAutumn as SeasonTemplate,
  cool_winter: coolWinter as SeasonTemplate,
  deep_winter: deepWinter as SeasonTemplate,
  clear_winter: clearWinter as SeasonTemplate,
};

export function getSeasonTemplate(key: SeasonKey): SeasonTemplate {
  return MAP[key];
}
