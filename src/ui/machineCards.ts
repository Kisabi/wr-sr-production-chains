import { vehiclesFor, type Building, type GameData } from "../core";
import { dicts, fill, type Lang } from "../i18n";
import { formatInt } from "./format";
import { vehicleName } from "./names";

/** Карточка машины. */
export interface MachineCard {
  id: string;
  name: string;
  icon?: string;
  /** Навык добычи, число. */
  skill: string;
  /** «1959–1982» / «с 1992»; нет $AVAILABLE — нет поля. */
  years?: string;
  /** Страна на языке интерфейса; нет — нет поля. */
  country?: string;
  /** Строка источника Workshop-машины: «Мод: <ITEM_NAME> (<ITEM_ID>)». */
  mod?: string;
}

/** Карточка машины: название, навык (по навыку здания или gravelMining), годы, страна. */
export function machineCard(data: GameData, vehicleId: string, lang: Lang): MachineCard {
  const t = dicts[lang];
  const v = data.vehicles?.[vehicleId];
  const years = v?.available
    ? v.available.to !== undefined
      ? fill(t.machineYears, { from: v.available.from, to: v.available.to })
      : fill(t.machineYearsOpen, { from: v.available.from })
    : undefined;
  const country = v?.country ? (v.country[lang] ?? v.country[lang === "ru" ? "en" : "ru"]) : undefined;
  return {
    id: vehicleId,
    name: vehicleName(data, vehicleId, lang),
    ...(v?.icon ? { icon: v.icon } : {}),
    ...(v?.source.kind === "workshop" ? { mod: fill(t.cardMod, { name: v.source.itemName ?? v.source.workshopId, id: v.source.workshopId }) } : {}),
    skill: formatInt(v?.skills.gravelMining ?? 0, lang),
    ...(years ? { years } : {}),
    ...(country ? { country } : {}),
  };
}

/** Слоты техники → группы по моделям в порядке слотов: [Э-10011Д × 2, Т-815 УДС × 1]. Пустые слоты пропускаются. */
export function machineGroups(data: GameData, slots: string[], lang: Lang): { card: MachineCard; count: number }[] {
  const groups: { card: MachineCard; count: number }[] = [];
  for (const id of slots) {
    if (id === "") continue;
    const g = groups.find((x) => x.card.id === id);
    if (g) g.count++;
    else groups.push({ card: machineCard(data, id, lang), count: 1 });
  }
  return groups;
}

export interface MachineOption {
  id: string;
  /** «Э-10011Д — навык 33»: для скринридера и подсказки. */
  label: string;
  /** Название по правилу локализации (нет числового $NAME — nameRaw, S-07). */
  name: string;
  icon?: string;
  /** Workshop-модель: короткая метка «мод» в списке и выбранном слоте. */
  mod?: true;
  /** «навык 33». */
  skill: string;
  /** Характеристики машины для карточки рядом со списком. */
  card: MachineCard;
  /** Годы выпуска: «1959–1982», «с 1992»; показываются под списком для выбранной машины. */
  years?: string;
}

/** Варианты машин для здания: «Э-10011Д — навык 33» и отдельно годы. */
export function machineOptions(data: GameData, b: Building, lang: Lang): MachineOption[] {
  const t = dicts[lang];
  return vehiclesFor(data, b).map((v): MachineOption => {
    const name = vehicleName(data, v.id, lang);
    const skill = fill(t.machineSkill, { skill: v.skills[b.vehicles!.miningSkill!] });
    const base = { id: v.id, label: `${name} — ${skill}`, name, skill, card: machineCard(data, v.id, lang), ...(v.icon ? { icon: v.icon } : {}), ...(v.source.kind === "workshop" ? { mod: true as const } : {}) };
    if (!v.available) return base;
    const years =
      v.available.to !== undefined
        ? fill(t.machineYears, { from: v.available.from, to: v.available.to })
        : fill(t.machineYearsOpen, { from: v.available.from });
    return { ...base, years };
  });
}
