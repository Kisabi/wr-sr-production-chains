// Загрузка урезанных script.ini техники из test/fixtures/vehicles/<источник>/<папка>.ini и сборка записей (общее для тестов техники).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeIni } from "../src/core/decodeIni";
import { parseIni } from "../src/core/parseIni";
import type { GameData } from "../src/core/types";
import type { CostModel } from "../src/core/vehicleCost";
import type { VehicleCatalog } from "../src/core/vehicleTarget";
import { buildVehicles, type Locale, type VehicleIniFile, type VehicleSrc } from "../src/core/vehicleBuild";

const DIR = "test/fixtures/vehicles";

export const costModel = (() => {
  const { _comment, ...model } = JSON.parse(readFileSync("scripts/config/vehicle-cost.json", "utf8")) as CostModel & { _comment?: string };
  return model as CostModel;
})();

export const ignoredTokens = new Set((JSON.parse(readFileSync("scripts/config/vehicle-ignored-tokens.json", "utf8")) as { tokens: string[] }).tokens);
const vehicleSkills = (JSON.parse(readFileSync("scripts/config/vehicle-skills.json", "utf8")) as { skills: Record<string, import("../src/core/vehicleBuild").SkillConfig> }).skills;

export const vehicleBuildOptions = {
  costModel,
  locale: { en: new Map<number, string>(), ru: new Map<number, string>(), pl: new Map<number, string>() },
  ignoredTokens,
  skills: vehicleSkills,
};

export function fixtureFiles(): VehicleIniFile[] {
  const files: VehicleIniFile[] = [];
  for (const src of readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    for (const f of readdirSync(join(DIR, src)).filter((n) => n.endsWith(".ini"))) {
      const bytes = new Uint8Array(readFileSync(join(DIR, src, f)));
      files.push({ src: src as VehicleSrc, folder: f.replace(/\.ini$/, ""), path: `${src}/${f}`, tokens: parseIni(decodeIni(bytes)) });
    }
  }
  return files;
}

export function fixtureLocale(): Locale {
  const raw = JSON.parse(readFileSync(join(DIR, "locale.json"), "utf8")) as Record<"en" | "ru" | "pl", Record<string, string>>;
  const map = (o: Record<string, string>) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v] as const));
  return { en: map(raw.en), ru: map(raw.ru), pl: map(raw.pl) };
}

export const fixtureBuild = () => buildVehicles(fixtureFiles(), { costModel, locale: fixtureLocale(), ignoredTokens });

export interface CardFixture {
  pl: string;
  /** Группа формул, по которой автор снял карточку. */
  costGroup: string;
  card: Record<string, number>;
}
export const cards = JSON.parse(readFileSync(join(DIR, "cards.json"), "utf8")) as Record<string, CardFixture>;

/** Цель-техника в цепочке: урезанный vehicles.json (costModel — из конфига) и урезанный GameData с линиями и сталелитейным заводом. */
export const chainCatalog = (): VehicleCatalog => ({
  ...(JSON.parse(readFileSync(join(DIR, "chain-catalog.json"), "utf8")) as Omit<VehicleCatalog, "costModel">),
  costModel,
});
export const chainData = (): GameData => JSON.parse(readFileSync(join(DIR, "chain-data.json"), "utf8")) as GameData;
