// Моды Workshop: разбор (core/workshop.ts), загрузка папки (ui/mods), данные с модами, автовыбор и выбор «в ожидании».
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildingFlows,
  buildingPower,
  calculateChain,
  decodeIni,
  nameIndex,
  parseWorkshopMod,
  producersOf,
  staff,
  workersWaterPerDay,
  sewageOf,
  type GameData,
  type ModFiles,
} from "../src/core";
import { indexFileList, sourcesFromEntries, sourcesFromIndex, type AnyEntry, type DirEntry, type FileEntry, type IndexedFile } from "../src/ui/mods/files";
import { loadMods, WASTE_RESOURCES } from "../src/ui/mods/load";
import { fallbackIcon, mergeMods, modInfo, storedBuildingName } from "../src/ui/mods/merge";
import { activeChoices, choiceStatus, pendingChoices, requiredMods } from "../src/ui/mods/pending";
import { ModStore, type StoredMod } from "../src/ui/mods/store";
import { modViews, reportView } from "../src/ui/mods/view";
import { emptySettings, producerChoices, sanitizeSettings, setRecipe } from "../src/ui/settings";
import { pruneOverrides } from "../src/ui/targets";
import { pruneDepositsInput } from "../src/ui/deposits";
import { buildingLabels } from "../src/ui/names";
import { toViewModel } from "../src/ui/viewModel";
import { vehicleBuildOptions } from "./vehicleFixtures";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const ROOT = "test/fixtures/workshop";
const ctx = { names: nameIndex(data), resources: data.resources, waste: WASTE_RESOURCES, vehicleBuild: vehicleBuildOptions };

/** Файлы мода из папки фикстур. */
function fixtureFiles(mod: string): ModFiles {
  const path = (p: string) => join(ROOT, mod, p);
  const exists = (p: string) => {
    try {
      return statSync(path(p)).isFile();
    } catch {
      return false;
    }
  };
  return { read: async (p) => (exists(p) ? new Uint8Array(readFileSync(path(p))) : undefined), has: exists };
}
const parse = (mod: string) => parseWorkshopMod(decodeIni(new Uint8Array(readFileSync(join(ROOT, mod, "workshopconfig.ini")))), fixtureFiles(mod), ctx);

/** Плоский список файлов (как у <input webkitdirectory>) от папки dir. */
function walk(dir: string, base = dir): IndexedFile[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return walk(p, base);
    return [{ path: `784150/${relative(base, p).replace(/\\/g, "/")}`, read: async () => new Uint8Array(readFileSync(p)) }];
  });
}

const COAL = "workshop:2914240581/kopalnia_wegiel";
const IRON = "workshop:2914240581/kopalnia_zelazo";
const VOLGA = "workshop:3797725827/plant";
const NII = "workshop:3723405070/nii2";

async function loadAll(previous: (id: string) => StoredMod | undefined = () => undefined) {
  return loadMods(sourcesFromIndex(walk(ROOT)), { data, previous, makeIcon: async (b) => `data:image/png;base64,${b.length}`, now: () => new Date("2026-12-06T00:00:00Z"), clock: () => 0 });
}

describe("разбор мода", () => {
  it("2914240581: два здания, id workshop:<ITEM_ID>/<папка>, имя по $NAME из данных, иконки imagegui → previewimage", async () => {
    const m = await parse("2914240581");
    expect(m.itemId).toBe("2914240581");
    expect(m.buildings.map((x) => x.building.id)).toEqual([COAL, IRON]);
    const coal = m.buildings[0]!;
    expect(coal.building.names).toEqual(ctx.names.get(6159));
    expect(coal.building.names.ru).toBe("Угольная шахта");
    expect(coal.building.names.en).toBe("Coal mine");
    expect(coal.building.source).toMatchObject({ kind: "workshop", workshopId: "2914240581", folder: "kopalnia_wegiel", itemName: "Coal and iron mines" });
    expect(coal.building).toMatchObject({ kind: "mine", workers: 400 });
    expect(coal.building.production).toEqual([{ resource: "rawcoal", perWorkerDay: 4.2 }]);
    expect(coal.icon).toBe("kopalnia_wegiel/imagegui.png");
    expect(m.buildings[1]!.icon).toBe("previewimage.png");
    expect(coal.building.raw).toBeUndefined();
  });

  it("$NAME_STR важнее всего; $ITEM_NAME в UTF-8; нет картинок — нет иконки (запасная — иконка выпуска)", async () => {
    const v = await parse("3797725827");
    expect(v.itemName).toBe("Химзавод");
    expect(v.buildings[0]!.building.nameRaw).toBe("Volga Chemical Works");
    expect(v.report.unknownResources).toEqual([]);
    const n = await parse("3723405070");
    expect(n.buildings[0]!.icon).toBeUndefined();
    expect(fallbackIcon(data, n.buildings[0]!.building)).toBe(data.resources.chemicals!.icon);
  });

  it("$ITEM_NAME · папка, если $NAME не найден, а зданий больше одного; windows-1250; нет building.ini — пропуск", async () => {
    const m = await parse("1000000001");
    expect(m.buildings[0]!.building.nameRaw).toBe("Kopalnia węgla Śląsk");
    expect(m.report.cp1250).toEqual(["kopalnia/building.ini"]);
    expect(m.report.skipped).toEqual([{ reason: "noBuildingIni", folder: "missing" }]);
    const twoNoNames = await parseWorkshopMod("$ITEM_ID 5\n$ITEM_TYPE WORKSHOP_ITEMTYPE_BUILDING\n$OBJECT_BUILDING a\n$OBJECT_BUILDING b\n$ITEM_NAME \"Mod\"", {
      read: async () => new TextEncoder().encode("$NAME 999999\n$TYPE_FACTORY\n$WORKERS_NEEDED 10\n$PRODUCTION steel 1"),
      has: () => false,
    }, ctx);
    expect(twoNoNames.buildings.map((x) => x.building.nameRaw)).toEqual(["Mod · a", "Mod · b"]);
  });

  it("вложенная папка через «\\» читается как «/»; неизвестные токены — только у принятых зданий", async () => {
    const asked: string[] = [];
    const m = await parseWorkshopMod("$ITEM_ID 6\n$ITEM_TYPE WORKSHOP_ITEMTYPE_BUILDING\n$OBJECT_BUILDING Sub\\plant\n$OBJECT_BUILDING house", {
      read: async (p) => {
        asked.push(p);
        return new TextEncoder().encode(p.startsWith("house") ? "$TYPE_LIVING\n$FOO_HOUSE 1" : "$TYPE_FACTORY\n$WORKERS_NEEDED 10\n$PRODUCTION steel 1\n$FOO_PLANT 1");
      },
      has: () => false,
    }, ctx);
    expect(asked).toEqual(["Sub/plant/building.ini", "house/building.ini"]);
    expect(m.buildings.map((x) => x.building.id)).toEqual(["workshop:6/Sub/plant"]);
    expect(m.report.unknownTokens).toEqual([{ key: "FOO_PLANT", uses: 1 }]);
    expect(m.report.skipped).toEqual([{ reason: "notChainBuilding", folder: "house", detail: "TYPE_LIVING" }]);
  });

  it("неподдерживаемый тип мода — пропуск с причиной", async () => {
    const m = await parseWorkshopMod("$ITEM_ID 1000000002\n$ITEM_TYPE WORKSHOP_ITEMTYPE_UNKNOWN\n", { read: async () => undefined, has: () => false }, ctx);
    expect(m.buildings).toEqual([]);
    expect(m.report.skipped).toEqual([{ reason: "notSupportedType", detail: "WORKSHOP_ITEMTYPE_UNKNOWN" }]);
  });

  it("разбирает $OBJECT_VEHICLE, обрезает $NAME_STR и даёт имя ITEM_NAME · папка при его отсутствии", async () => {
    const jelcz = await parse("3833494437");
    expect(jelcz.vehicles).toHaveLength(1);
    expect(jelcz.vehicles![0]).toMatchObject({
      id: "workshop:3833494437/c417_d18_kryta",
      src: "workshop",
      nameRaw: "Jelcz C417D + D18 covered semitrailer",
      type: "ROAD",
    });

    const excavators = await parse("3774881015");
    expect(excavators.vehicles?.map((v) => [v.id, v.nameRaw, v.units[0]?.P])).toEqual([
      ["workshop:3774881015/d-0.25", "D-0.25 excavator 挖掘机", 29],
      ["workshop:3774881015/tr-0.25", "TR-0.25 excavator 挖掘机", 44],
    ]);
  });

  it("собирает полный Workshop-состав и не выводит $PURCHASE_EXCLUDE часть отдельно", async () => {
    const m = await parse("2188103755");
    expect(m.vehicles).toHaveLength(1);
    expect(m.vehicles![0]).toMatchObject({ id: "workshop:2188103755/wm15", group: "track", src: "workshop" });
    expect(m.vehicles![0]!.units.map((u) => [u.role, u.W])).toEqual([["head", 32], ["set", 0]]);
    expect(m.report.vehicles).toMatchObject({ models: 1, excluded: { purchaseExclude: 1 }, unresolved: [] });
  });

  it("3723405070: люди 400 + 250 = 650 в работниках, воде, стоках и базовой мощности; выпуск 8.8 т/день — по 400", async () => {
    const b = (await parse("3723405070")).buildings[0]!.building;
    expect(b.professors).toBe(250);
    expect(staff(b)).toBe(650);
    expect(workersWaterPerDay(b)).toBeCloseTo(650 * 0.02, 9);
    expect(sewageOf(b, 1, 0).perDay).toBeCloseTo(13, 9);
    expect(buildingPower(b).baseMW).toBeCloseTo(650 * 0.0005, 9);
    const f = buildingFlows(b, { year: 1960, quality: 1 });
    expect(f.outputs.get("chemicals")).toBeCloseTo(8.8, 9);
    expect(f.inputs.get("oil")).toBeCloseTo(14.5, 9);
  });
});

describe("загрузка папки 784150 (плоский список, как <input webkitdirectory>)", () => {
  it("моды, здания, пропуски и замена с сохранением вкл./выкл.", async () => {
    const { mods, report } = await loadAll();
    expect(report.found).toBe(8);
    expect(mods.map((m) => m.itemId).sort()).toEqual(["1000000001", "2188103755", "2914240581", "3723405070", "3774881015", "3797725827", "3833494437"]);
    expect(report.added.reduce((n, a) => n + a.buildings, 0)).toBe(5);
    expect(report.added.reduce((n, a) => n + a.vehicles, 0)).toBe(4);
    expect(report.skipped.map((s) => [s.itemId, s.reason])).toEqual([
      ["1000000001", "noBuildingIni"],
      ["1000000002", "notSupportedType"],
      ["2188103755", "vehicleExcluded"],
    ]);
    expect(report.replaced).toEqual([]);
    const coal = mods.find((m) => m.itemId === "2914240581")!;
    expect(coal).toMatchObject({ enabled: true, loadedAt: "2026-12-06T00:00:00.000Z" });
    // Иконки — через makeIcon; одна картинка мода уменьшается один раз.
    expect(Object.keys(coal.icons).sort()).toEqual([COAL, IRON]);
    expect(mods.find((m) => m.itemId === "3723405070")!.icons).toEqual({});

    const again = await loadAll((id) => (id === "2914240581" ? { ...coal, enabled: false } : undefined));
    expect(again.report.replaced.map((r) => r.itemId)).toEqual(["2914240581"]);
    expect(again.mods.find((m) => m.itemId === "2914240581")!.enabled).toBe(false);

    const v = reportView(report, "ru");
    expect(v.summary).toBe("Добавлено модов: 7, зданий: 5, моделей техники: 4. Найдено workshopconfig.ini: 8, за 0 с.");
    expect(v.skippedTitle).toBe("Пропущено: 2");
    expect(v.skipped).toEqual([
      "Test vehicle (1000000002): неподдерживаемый тип мода (WORKSHOP_ITEMTYPE_UNKNOWN)",
      "Polish State Railways part 6.0- Track Builder and Motor Dresine pack (2188103755): модели техники исключены сборкой (purchaseExclude: 1)",
    ]);
    // «нет building.ini» — ошибка самого мода: одна строка со списком (мод, папка).
    expect(v.brokenTitle).toBe("Пропущено из-за ошибок в моде: 1");
    expect(v.broken).toEqual(["Test cp1250 (1000000001) · missing"]);
  });

  it("регистр имён файлов не важен; без workshopconfig.ini модов нет", () => {
    const files = [{ path: "x/MOD/WorkshopConfig.ini", read: async () => new Uint8Array() }, { path: "x/other/building.ini", read: async () => new Uint8Array() }];
    expect(sourcesFromIndex(files).map((s) => [s.root, s.folder])).toEqual([["x/MOD", "MOD"]]);
    expect(sourcesFromIndex([])).toEqual([]);
    expect(indexFileList([])).toEqual([]);
  });

  it("перетаскивание: мод — папка с workshopconfig.ini, внутрь мода не спускаемся, файлы — по пути", async () => {
    const listed: string[] = [];
    const file = (fullPath: string): FileEntry => ({
      isDirectory: false, isFile: true, name: fullPath.slice(fullPath.lastIndexOf("/") + 1), fullPath,
      file: (ok) => ok(new File([readFileSync(join(ROOT, fullPath.replace(/^\/784150\//, "")))], "f")),
    });
    const dir = (fullPath: string): DirEntry => {
      const disk = join(ROOT, fullPath.replace(/^\/784150\/?/, ""));
      return {
        isDirectory: true, isFile: false, name: fullPath.slice(fullPath.lastIndexOf("/") + 1), fullPath,
        createReader: () => {
          let done = false;
          return {
            readEntries: (ok) => {
              listed.push(fullPath);
              if (done) return ok([]);
              done = true;
              ok(readdirSync(disk).map((n): AnyEntry => (statSync(join(disk, n)).isDirectory() ? dir(`${fullPath}/${n}`) : file(`${fullPath}/${n}`))));
            },
          };
        },
        getFile: (p, _o, ok, err) => (statSync(join(disk, p), { throwIfNoEntry: false })?.isFile() ? ok(file(`${fullPath}/${p}`)) : err?.(new Error("NotFound"))),
      };
    };
    const sources = await sourcesFromEntries([dir("/784150")]);
    expect(sources.map((s) => s.folder)).toEqual(["1000000001", "1000000002", "2188103755", "2914240581", "3723405070", "3774881015", "3797725827", "3833494437"]);
    expect(listed.some((p) => p.includes("kopalnia_wegiel"))).toBe(false);
    const { mods } = await loadMods(sources, { data, previous: () => undefined, makeIcon: async () => "data:x" });
    expect(mods.flatMap((m) => m.buildings.map((b) => b.id))).toContain(NII);
  });
});

describe("данные с модами", () => {
  const modsP = loadAll().then((r) => r.mods);

  it("включённые моды — в buildings, выключенные — нет; исходные данные не меняются", async () => {
    const mods = await modsP;
    const d = mergeMods(data, mods);
    expect(d.buildings[NII]).toBeDefined();
    expect(d.buildings[NII]!.icon).toBe(data.resources.chemicals!.icon);
    expect(d.buildings[COAL]!.icon).toMatch(/^data:/);
    expect(data.buildings[NII]).toBeUndefined();
    const off = mergeMods(data, mods.map((m) => (m.itemId === "3723405070" ? { ...m, enabled: false } : m)));
    expect(off.buildings[NII]).toBeUndefined();
    expect(mergeMods(data, [])).toBe(data);
  });

  it("метка «мод», различитель « · N раб.» по полному штату", async () => {
    const d = mergeMods(data, await modsP);
    const labels = buildingLabels(d, "ru");
    expect(labels[NII]!.dlc).toBe("mod");
    expect(labels[VOLGA]!.dlc).toBe("mod");
    const twin = { ...d.buildings[NII]!, id: "workshop:9/x", professors: undefined };
    const l2 = buildingLabels({ buildings: { [NII]: d.buildings[NII]!, "workshop:9/x": twin } }, "ru");
    expect(l2[NII]!.name).toBe("Advanced Chemical Factory · 650 раб., в т. ч. 250 с высшим образованием");
    expect(l2["workshop:9/x"]!.name).toBe("Advanced Chemical Factory · 400 раб.");
  });

  it("автовыбор не берёт мод по умолчанию, с настройкой — берёт; явный выбор работает всегда", async () => {
    const d = mergeMods(data, await modsP);
    const base = { targets: [{ resource: "chemicals", perDay: 8.8 }], year: 1960, quality: 1, recipe: {}, imports: [], producerMode: "minWorkers" as const };
    const plain = calculateChain(d, base);
    expect(plain.autoProducers.chemicals!.candidates.map((c) => c.buildingId)).not.toContain(NII);
    expect(plain.nodes.chemicals!.producerId).not.toMatch(/^workshop:/);
    const withMods = calculateChain(d, { ...base, modsInAuto: true });
    expect(withMods.autoProducers.chemicals!.candidates.map((c) => c.buildingId)).toContain(VOLGA);
    const fixed = calculateChain(d, { ...base, producerMode: undefined });
    expect(fixed.nodes.chemicals!.producerId).not.toMatch(/^workshop:/);
    const explicit = calculateChain(d, { ...base, recipe: { chemicals: NII } });
    expect(explicit.nodes.chemicals).toMatchObject({ producerId: NII, built: 1 });
    expect(explicit.buildings[NII]).toMatchObject({ count: 1, workers: 650, professors: 250 });
  });

  it("«Производитель по умолчанию»: здания модов в конце блока с меткой и строкой «Мод: …»", async () => {
    const d = mergeMods(data, await modsP);
    const s = { ...emptySettings(), producerMode: "fixed" as const };
    const chem = producerChoices(d, s, { year: 1960, quality: 1 }, "ru").find((c) => c.resource === "chemicals")!;
    const ids = chem.options.map((o) => o.id);
    expect(ids.slice(-2).sort()).toEqual([NII, VOLGA].sort());
    expect(chem.options.find((o) => o.id === NII)).toMatchObject({ mod: true, dlc: "mod", modLine: "Мод: Advanced Chemical Factory (3723405070)", workers: "400 + 250 с высшим образованием" });
    expect(chem.options[0]!.isDefault).toBe(true);
    expect(chem.options[0]!.mod).toBe(false);
  });

  it("список модов в настройках", async () => {
    const v = modViews(await modsP, data, "ru");
    const coal = v.find((m) => m.itemId === "2914240581")!;
    expect(coal).toMatchObject({ name: "Coal and iron mines", enabled: true, count: "зданий: 2" });
    expect(coal.buildings.map((b) => [b.name, b.type])).toEqual([["Железный рудник", "TYPE_MINE_IRON"], ["Угольная шахта", "TYPE_MINE_COAL"]].sort((a, b) => a[0]!.localeCompare(b[0]!, "ru")));
  });
});

describe("выбор на здании мода «в ожидании»", () => {
  const opts = { year: 1960, quality: 1 };

  it("без мода выбор не удаляется, расчёт — как без выбора, пометка; vanilla-id удаляется", async () => {
    const recipe = { chemicals: NII, steel: "vanilla:nonexistent" };
    expect(choiceStatus(data, NII, () => false)).toBe("pending");
    expect(choiceStatus(data, "vanilla:nonexistent", (id) => id in data.buildings)).toBe("drop");
    expect(activeChoices(data, recipe)).toEqual({ steel: "vanilla:nonexistent" });
    expect(pendingChoices(data, recipe)).toEqual({ chemicals: NII });

    // Настройки (settings.v1) и переопределения цепочки (targets.v2).
    const s = sanitizeSettings(data, { ...emptySettings(), recipe });
    expect(s.recipe).toEqual({ chemicals: NII });
    expect(pruneOverrides(data, recipe, {}, opts, "fixed")).toEqual({ chemicals: NII });
    // Залежи.
    expect(pruneDepositsInput(data, { [COAL]: [], "vanilla:nonexistent": [] } as never)).toEqual({ [COAL]: [] });

    const r = calculateChain(data, { targets: [{ resource: "chemicals", perDay: 8.8 }], ...opts, recipe: activeChoices(data, { chemicals: NII }), imports: [] });
    expect(r.nodes.chemicals!.producerId).not.toBe(NII);
    const vm = toViewModel(r, data, "ru", { pending: { recipe: { chemicals: NII }, name: () => "Advanced Chemical Factory" } });
    expect(vm.warnings.join("\n")).toMatch(/Advanced Chemical Factory \(мод 3723405070, не загружен\) → используется /);

    // После загрузки мода выбор снова действует.
    const d = mergeMods(data, (await loadAll()).mods);
    expect(activeChoices(d, { chemicals: NII })).toEqual({ chemicals: NII });
    expect(calculateChain(d, { targets: [{ resource: "chemicals", perDay: 8.8 }], ...opts, recipe: { chemicals: NII }, imports: [] }).nodes.chemicals!.producerId).toBe(NII);
  });

  it("пометка в «Производителе по умолчанию»; явный другой выбор её снимает", async () => {
    const d = mergeMods(data, (await loadAll()).mods.filter((m) => m.itemId !== "3723405070"));
    const s = { ...emptySettings(), producerMode: "fixed" as const, recipe: { chemicals: NII } };
    const stored = (await loadAll()).mods;
    const chem = producerChoices(d, s, opts, "ru", (id) => storedBuildingName(stored, id, "ru")).find((c) => c.resource === "chemicals")!;
    expect(chem.pending).toMatch(/^Advanced Chemical Factory \(мод 3723405070, не загружен\) → используется /);
    expect(setRecipe(d, s, "chemicals", VOLGA, opts).recipe).toEqual({ chemicals: VOLGA });
  });

  it("выбор «в ожидании» держит строку в Настройках, даже если производитель один; выбор снят — строки нет", () => {
    const single = Object.keys(data.resources).find((r) => producersOf(data, r).length === 1)!;
    const s = { ...emptySettings(), recipe: { [single]: NII } };
    const row = producerChoices(data, s, opts, "ru").find((c) => c.resource === single)!;
    expect(row.pending).toMatch(/^workshop:3723405070\/nii2 \(мод 3723405070, не загружен\) → используется /);
    expect(row.pending).not.toContain("авто");
    expect(producerChoices(data, emptySettings(), opts, "ru").some((c) => c.resource === single)).toBe(false);
  });

  it("requiredMods: ITEM_ID из переопределений и залежей; диалог «Цепочки» узнаёт, сохранён ли мод", async () => {
    expect(requiredMods({ recipe: { chemicals: NII, gravel: "vanilla:gravel_processing" }, deposits: { [COAL]: {}, [IRON]: {} } })).toEqual(["2914240581", "3723405070"]);
    const mods = (await loadAll()).mods.map((m) => (m.itemId === "3723405070" ? { ...m, enabled: false } : m));
    expect(modInfo(mods, "3723405070")).toEqual({ name: "Advanced Chemical Factory", stored: true, enabled: false });
    expect(modInfo(mods, "42")).toEqual({ name: "42", stored: false, enabled: false });
  });
});

describe("хранилище модов", () => {
  const mod = { itemId: "1", itemName: "M", enabled: true, loadedAt: "", buildings: [], icons: {}, report: { skipped: [], unknownTokens: [], unknownResources: [], cp1250: [] } } satisfies StoredMod;

  it("нет IndexedDB или ошибка открытия — моды в памяти, failed", async () => {
    const none = await ModStore.open(undefined);
    expect(none.failed).toBe(true);
    const broken = { open: () => { throw new Error("SecurityError"); } } as unknown as IDBFactory;
    const s = await ModStore.open(broken);
    expect(s.failed).toBe(true);
    await s.put(mod);
    expect(s.list()).toEqual([mod]);
    await s.remove("1");
    expect(s.list()).toEqual([]);
  });

  it("ошибка открытия через onerror — тоже память", async () => {
    const factory = {
      open: () => {
        const r: Record<string, unknown> = { error: new Error("QuotaExceeded") };
        queueMicrotask(() => (r.onerror as () => void)());
        return r;
      },
    } as unknown as IDBFactory;
    const s = await ModStore.open(factory);
    expect(s.failed).toBe(true);
  });
});
