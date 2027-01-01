// Статистика сохранения (2.2b): разбор stats.ini, окно 365 дней, чтение хвоста, «Уже есть» из статистики (слой, 2.2c), хранение, показ.
// Фикстуры test/fixtures/stats/ — урезанные stats.ini сохранений автора (scripts/make-stats-fixtures.ts):
// 4231 (2053, поздняя игра; с последней записи 2051), 2943 (1960–1964; с границы окна), 27347 (35 дней, весь файл).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseStatsRecords, spendTotal, statsDayToDate, statsHasWindow, statsRemainder, summarizeStats, type GameData, type StatsSummary } from "../src/core";
import { modesToInput, parseChain, serializeChain, type ResourceModes } from "../src/ui/targets";
import { statsAmount, statsLayer } from "../src/ui/stats/fill";
import { readStatsBlob } from "../src/ui/stats/load";
import { parseStatsState } from "../src/ui/stats/store";
import { statsDateText, statsView } from "../src/ui/stats/view";

const data = JSON.parse(readFileSync("public/data/data.json", "utf8")) as GameData;
const known = new Set(Object.keys(data.resources));
const fixture = (name: string) => readFileSync(`test/fixtures/stats/${name}.ini`, "latin1");
const summary = (name: string): StatsSummary => summarizeStats(parseStatsRecords(fixture(name)), known)!;

/** Синтетическая запись: блоки → строки «id число». */
function rec(n: number, day: number, year: number, blocks: Record<string, [string, number][]>): string {
  const body = Object.entries(blocks).map(([b, rows]) => [`$${b}`, "-------------", ...rows.map(([id, v]) => `   ${id} ${v.toFixed(6)} 0.000000`), "$end"].join("\r\n"));
  return [`$STAT_RECORD ${n}`, "====", `$DATE_DAY ${day}`, `$DATE_YEAR ${year} `, "Resources ", ...body, "$Citizens_Born 3", "$Citizens_Status 0 0.5"].join("\r\n");
}

describe("разбор stats.ini: 4231 (поздняя игра)", () => {
  const parse = parseStatsRecords(fixture("4231"));
  const s = summary("4231");

  it("сумма записей 2052 года = эталон SPEC (панель «Ub. rok») до сотых", () => {
    const y = parse.records.filter((r) => r.year === 2052);
    const total = (id: string) => {
      const t = { p: 0, i: 0, e: 0, f: 0, c: 0, s: 0, v: 0 };
      for (const r of y) {
        const f = r.resources[id];
        if (!f) continue;
        t.p += f.produced;
        t.i += f.import;
        t.e += f.export;
        t.f += f.spend.f;
        t.c += f.spend.c;
        t.s += f.spend.s;
        t.v += f.spend.v;
      }
      return t;
    };
    const plants = total("plants");
    expect(plants.p).toBeCloseTo(48166.86, 1);
    expect(plants.i).toBeCloseTo(6854.41, 1);
    expect(plants.f).toBeCloseTo(48967.84, 1);
    const steel = total("steel");
    expect(steel.p).toBeCloseTo(14245.21, 1);
    expect(steel.e).toBeCloseTo(2484.0, 1);
    expect(steel.f).toBeCloseTo(8033.18, 1);
    expect(steel.c).toBeCloseTo(781.25, 1);
    const oil = total("oil");
    expect(oil.p).toBeCloseTo(18828.39, 1);
    expect(oil.i).toBeCloseTo(12232.8, 1);
    expect(oil.f).toBeCloseTo(31273.25, 1);
    // Электричество: экспорт на оба рынка (RUB + USD) складывается.
    const el = total("eletric");
    expect(el.p).toBeCloseTo(1193583.92, 0);
    expect(el.e).toBeCloseTo(78892.04, 0);
    expect(el.f).toBeCloseTo(348001.59, 0);
    expect(el.s).toBeCloseTo(573431.37, 0);
    expect(el.v).toBeCloseTo(193025.08, 0);
  });

  it("окно 365 дней: 101 запись, делитель 365, дата последней записи; хвост (обрезанная запись, $STAT_CURRENT) не считается", () => {
    expect(s.last).toEqual({ day: 286, year: 2053 });
    expect(s.days).toBe(365);
    expect(s.records).toBe(101);
    expect(s.short).toBe(false);
    expect(s.unknownBlocks).toEqual([]);
    expect(s.unknownResources).toEqual([]);
  });

  it("т/день за 365 дней = таблица разведки (notes/reports/archive/2.1.0/recon-stats.md, п. 3)", () => {
    const r = s.resources;
    expect(r.rawcoal!.produced).toBeCloseTo(828.02, 2);
    expect(spendTotal(r.rawcoal!)).toBeCloseTo(827.96, 2);
    expect(r.cement!.produced).toBeCloseTo(69.6, 2);
    expect(spendTotal(r.cement!)).toBeCloseTo(8.02, 2);
    expect(r.cement!.export).toBeCloseTo(62.96, 2);
    expect(r.plants!.produced).toBeCloseTo(131.82, 2);
    expect(r.plants!.import).toBeCloseTo(23.3, 2);
    expect(r.oil!.import).toBeCloseTo(35.51, 2);
    expect(r.eletric!.export).toBeCloseTo(216.14, 2);
    // Вода: только потребление, добычи в статистике нет.
    expect(r.water!.produced).toBe(0);
    expect(spendTotal(r.water!)).toBeCloseTo(1739.87, 2);
  });

  it("остаток: P − S − E по умолчанию, P − S при «экспорт свободен»; импорт не прибавляется", () => {
    expect(statsRemainder(s.resources.cement!, false)).toBeCloseTo(-1.38, 2);
    expect(statsRemainder(s.resources.cement!, true)).toBeCloseTo(61.59, 2);
    expect(statsRemainder(s.resources.steel!, false)).toBeCloseTo(5.82, 2);
    expect(statsRemainder(s.resources.oil!, false)).toBeCloseTo(-35.97, 2);
  });
});

describe("разбор stats.ini: 2943 и 27347", () => {
  it("2943: старый прайс не мешает; почти всё ввозится; workers пропускаются молча", () => {
    const s = summary("2943");
    expect(s.last).toEqual({ day: 98, year: 1964 });
    expect(s.days).toBe(365);
    expect(s.records).toBe(74);
    expect(s.resources.workers).toBeUndefined();
    expect(s.unknownResources).toEqual([]);
    expect(s.resources.steel!.produced).toBeCloseTo(0.19, 2);
    expect(s.resources.steel!.import).toBeCloseTo(2.26, 2);
    expect(s.resources.gravel!.import).toBeCloseTo(5.28, 2);
    expect(s.resources.eletric!.import).toBeCloseTo(39.37, 2);
    expect(statsRemainder(s.resources.gravel!, false)).toBe(0);
  });

  it("27347: история 35 дней — запись 0 (364/1959) исключена, делитель 35, short", () => {
    const s = summary("27347");
    expect(s.last).toEqual({ day: 34, year: 1960 });
    expect(s.days).toBe(35);
    expect(s.records).toBe(11);
    expect(s.short).toBe(true);
    expect(s.resources.rawbauxite!.produced).toBeCloseTo(15.55, 2);
    expect(s.resources.oil!.produced).toBeCloseTo(4.06, 2);
    expect(s.resources.oil!.export).toBeCloseTo(0.67, 2);
  });
});

describe("разбор stats.ini: синтетика", () => {
  it("одна запись — статистики ещё нет (null)", () => {
    expect(summarizeStats(parseStatsRecords(rec(0, 52, 1960, { Resources_Produced: [] })))).toBeNull();
  });

  it("запись 0 не входит в сумму, записи с одной датой суммируются, International* — в импорт и экспорт", () => {
    const text = [
      rec(0, 0, 1960, { Resources_Produced: [["steel", 999]] }),
      rec(1, 10, 1960, { Resources_Produced: [["steel", 10]], Resources_ImportInternationalRUB: [["oil", 5]] }),
      rec(2, 10, 1960, { Resources_Produced: [["steel", 0.5]], Resources_ExportInternationalUSD: [["steel", 2]] }),
      rec(3, 20, 1960, { Resources_Produced: [["steel", 9.5]], Resources_SpendVehicles: [["oil", 1]] }),
    ].join("\r\n");
    const s = summarizeStats(parseStatsRecords(text))!;
    expect(s.days).toBe(20);
    expect(s.records).toBe(3);
    expect(s.resources.steel!.produced).toBeCloseTo(1, 9);
    expect(s.resources.steel!.export).toBeCloseTo(0.1, 9);
    expect(s.resources.oil!.import).toBeCloseTo(0.25, 9);
    expect(s.resources.oil!.spend.v).toBeCloseTo(0.05, 9);
  });

  it("Economy_* и Waste_Production* пропускаются, незнакомый блок и id — в отчёт, $STAT_CURRENT и $STAT_CITY не читаются", () => {
    const text = [
      "   steel 1000.0 0.0",
      "$end",
      rec(0, 0, 1961, {}),
      rec(1, 100, 1961, {
        Economy_SellCostRUB: [["steel", 500]],
        Waste_ProductionFactories: [["steel", 77]],
        Resources_NewThing: [["steel", 3]],
        Resources_Produced: [["steel", 100], ["unobtainium", 4], ["workers", 50]],
      }),
      "$STAT_CURRENT",
      "$DATE_DAY 0",
      "$DATE_YEAR 0",
      "$Resources_Produced",
      "   steel 12345 0",
      "$end",
      "$STAT_CITY 0",
    ].join("\r\n");
    const s = summarizeStats(parseStatsRecords(text), known)!;
    expect(s.days).toBe(100);
    expect(s.resources.steel!.produced).toBeCloseTo(1, 9);
    expect(s.unknownBlocks).toEqual(["Resources_NewThing"]);
    expect(s.unknownResources).toEqual(["unobtainium"]);
    expect(s.resources.workers).toBeUndefined();
  });

  it("граница окна: последняя запись не позже T − 365; хвост без неё — окна нет", () => {
    const text = [rec(10, 0, 1970, {}), rec(11, 100, 1970, { Resources_Produced: [["coal", 365]] }), rec(12, 100, 1971, { Resources_Produced: [["coal", 365]] })].join("\r\n");
    const p = parseStatsRecords(text);
    expect(statsHasWindow(p.records)).toBe(true);
    const s = summarizeStats(p)!;
    expect(s.days).toBe(365);
    expect(s.records).toBe(1);
    expect(s.resources.coal!.produced).toBeCloseTo(1, 9);
    // Без записи 10 граница — запись 11 (ровно T − 365); без обеих окна нет.
    expect(statsHasWindow(p.records.slice(1))).toBe(true);
    expect(statsHasWindow(p.records.slice(2))).toBe(false);
  });

  it("редкие записи: делитель — от последней записи до окна, даже если он длиннее 365", () => {
    const text = [rec(10, 0, 1970, {}), rec(11, 101, 1970, { Resources_Produced: [["coal", 1]] }), rec(12, 100, 1971, { Resources_Produced: [["coal", 464]] })].join("\r\n");
    const s = summarizeStats(parseStatsRecords(text))!;
    expect(s.days).toBe(465);
    expect(s.records).toBe(2);
    expect(s.resources.coal!.produced).toBeCloseTo(1, 9);
  });

  it("день года → дата (год 365 дней)", () => {
    expect(statsDayToDate(0)).toEqual({ month: 1, date: 1 });
    expect(statsDayToDate(36)).toEqual({ month: 2, date: 6 });
    expect(statsDayToDate(286)).toEqual({ month: 10, date: 14 });
    expect(statsDayToDate(364)).toEqual({ month: 12, date: 31 });
  });
});

describe("чтение хвоста файла (Blob)", () => {
  it("срез удваивается до границы окна; итог = разбор всего текста", async () => {
    const text = fixture("4231");
    const r = await readStatsBlob(new Blob([text]), known, 8 * 1024);
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.bytesRead).toBeLessThan(text.length);
    expect(r.summary).toEqual(summary("4231"));
  });

  it("короткая история читается целиком (27347)", async () => {
    const r = await readStatsBlob(new Blob([fixture("27347")]), known, 1024);
    expect(r.kind === "ok" && r.summary.days).toBe(35);
  });

  it("не stats.ini и одна запись", async () => {
    expect(await readStatsBlob(new Blob(["$TYPE_FACTORY\n$WORKERS_NEEDED 100\n"]), known)).toEqual({ kind: "notStats" });
    expect(await readStatsBlob(new Blob([rec(0, 52, 1960, {})]), known)).toEqual({ kind: "empty" });
  });
});

describe("«Уже есть» из статистики", () => {
  const s = summary("4231");

  it("порог автозаполнения max(0.1 т/день, 1 % выпуска) (S-61, 2026-12-11): на данных сейва 4231", () => {
    // Остаток rawcoal 0.061 при выпуске 828 — шум склада: порог 8.28.
    const f = s.resources.rawcoal!;
    expect(statsRemainder(f, false)).toBeGreaterThan(0);
    expect(statsRemainder(f, false)).toBeLessThan(0.1 * 1);
    expect(statsAmount(s, "rawcoal", true)).toBeNull();
    // Электричество: при свободном экспорте остаток 216.7 при выпуске 3456 (порог 34.6) — заполняется; без экспорта 0.516 — шум.
    expect(statsAmount(s, "eletric", true)).toBe(216.65);
    expect(statsAmount(s, "eletric", false)).toBeNull();
    // Ниже абсолютного порога при малом выпуске: порог 0.1, не 1 %.
    const tiny = { ...s, resources: { steel: { produced: 5, spend: { f: 4.95, s: 0, c: 0, v: 0 }, import: 0, export: 0 } } };
    expect(statsAmount(tiny, "steel", false)).toBeNull(); // 0.05 < 0.1
    const edge = { ...s, resources: { steel: { produced: 5, spend: { f: 4.875, s: 0, c: 0, v: 0 }, import: 0, export: 0 } } };
    expect(statsAmount(edge, "steel", false)).toBe(0.12); // выше порога — заполняется (0.125, вниз до сотых)
    // Порог — только для автозаполнения: ручное значение в режиме не проходит через statsAmount.
    const input = modesToInput({ rawcoal: { mode: "existing", amount: "0.06", all: false } }, statsLayer(s, true));
    expect(input.existing.rawcoal).toBe(0.06);
  });

  it("число — остаток, округлённый вниз до сотых; ≤ 0, шум ниже порога и вода — нет", () => {
    expect(statsAmount(s, "rawcoal", false)).toBeNull(); // 0.061 т/день при выпуске 828 — ниже max(0.1; 1 %) = 8.28
    expect(statsAmount(s, "cement", false)).toBeNull();
    expect(statsAmount(s, "cement", true)).toBe(61.58);
    expect(statsAmount(s, "water", true)).toBeNull();
    expect(statsAmount(s, "concrete", false)).toBeNull(); // нет в статистике
  });

  it("слой: все ресурсы статистики с остатком > 0 (не только цепочки); вода и тепло — нет", () => {
    const layer = statsLayer(s, true);
    expect(layer.rawcoal).toBeUndefined();
    expect(layer.cement).toBe(61.58);
    expect(layer.steel).toBe(statsAmount(s, "steel", true));
    expect(layer.water).toBeUndefined();
    expect(layer.heat).toBeUndefined();
    expect(Object.values(layer).every((v) => v > 0)).toBe(true);
    // Без экспорта у цемента остатка нет.
    expect(statsLayer(s, false).cement).toBeUndefined();
  });

  it("в расчёт: слой под ручными записями; ручное «Уже есть», «Импорт» и «Производить» главнее", () => {
    const layer = statsLayer(s, true);
    const modes: ResourceModes = {
      cement: { mode: "existing", amount: "5", all: false },
      oil: { mode: "import" },
      steel: { mode: "build" },
    };
    const input = modesToInput(modes, layer);
    expect(input.existing.cement).toBe(5);
    expect(input.existing.rawcoal).toBeUndefined();
    expect(input.existing.steel).toBeUndefined();
    expect(input.existing.oil).toBeUndefined();
    expect(input.imports).toEqual(["oil"]);
    // Выключенное автозаполнение — пустой слой: остаются только ручные.
    expect(modesToInput(modes, {}).existing).toEqual({ cement: 5 });
  });

  it("записи из статистики 2.2b (src: \"stats\") при чтении отбрасываются; «Производить» переживает хранилище", () => {
    const raw = JSON.stringify({ targets: [], modes: { steel: { mode: "existing", amount: "5.82", all: false, src: "stats" }, coal: { mode: "existing", amount: "1", all: false }, iron: { mode: "build" } } });
    expect(parseChain(raw).modes).toEqual({ coal: { mode: "existing", amount: "1", all: false }, iron: { mode: "build" } });
    const modes: ResourceModes = { iron: { mode: "build" }, coal: { mode: "existing", amount: "1", all: false } };
    expect(parseChain(serializeChain([], {}, {}, modes)).modes).toEqual(modes);
  });
});

describe("хранение итога (wrsr-chains:stats.v1)", () => {
  it("итог и переключатель переживают JSON; испорченное — пусто; неверный ресурс отброшен", () => {
    const s = summary("27347");
    const state = { exportFree: true, autofill: false, stats: { fileName: "stats.ini", summary: s } };
    expect(parseStatsState(JSON.stringify(state))).toEqual(state);
    expect(parseStatsState("{oops")).toEqual({ exportFree: false, autofill: true, stats: null });
    expect(parseStatsState(null)).toEqual({ exportFree: false, autofill: true, stats: null });
    // Хранилище 2.2b без поля autofill — автозаполнение вкл.
    expect(parseStatsState(JSON.stringify({ exportFree: false, stats: null })).autofill).toBe(true);
    expect(parseStatsState(JSON.stringify({ exportFree: false, stats: { fileName: "a", summary: { ...s, days: 0 } } })).stats).toBeNull();
    const bad = { ...s, resources: { ...s.resources, oil: { produced: "x" } } };
    expect(parseStatsState(JSON.stringify({ stats: { fileName: "a", summary: bad } })).stats!.summary.resources.oil).toBeUndefined();
  });
});

describe("показ статистики", () => {
  it("дата: ДД.ММ.ГГГГ / Oct 14, 2053", () => {
    expect(statsDateText({ day: 286, year: 2053 }, "ru")).toBe("14.10.2053");
    expect(statsDateText({ day: 286, year: 2053 }, "en")).toBe("Oct 14, 2053");
    expect(statsDateText({ day: 0, year: 1960 }, "ru")).toBe("01.01.1960");
  });

  it("таблица: вода с пометкой и без остатка, электричество в МВт·ч, свободные — отмечены; история короче года — предупреждение", () => {
    const v = statsView(data, { fileName: "stats.ini", summary: summary("4231") }, true, "ru");
    expect(v.title).toBe("Статистика на 14.10.2053 (stats.ini)");
    expect(v.period).toBe("Среднее за 365 дн., записей: 101");
    expect(v.shortWarning).toBeUndefined();
    const row = (r: string) => v.rows.find((x) => x.resource === r)!;
    expect(row("water")).toMatchObject({ free: "—", fillable: false, unit: "м³/сут." });
    expect(row("water").note).toBeDefined();
    expect(row("eletric").unit).toBe("МВт·ч/день");
    expect(row("cement")).toMatchObject({ fillable: true, export: "62,96" });
    expect(row("plants").fillable).toBe(false);
    expect(statsView(data, { fileName: "stats.ini", summary: summary("27347") }, false, "en").shortWarning).toContain("35 days");
    const oneDay = { fileName: "stats.ini", summary: { ...summary("27347"), days: 1 } };
    expect(statsView(data, oneDay, false, "en").shortWarning).toContain("one day");
    expect(statsView(data, oneDay, false, "ru").shortWarning).toContain("один день");
  });
});
