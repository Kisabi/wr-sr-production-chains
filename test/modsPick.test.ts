// «Выбрать папку…»: список файлов из <input webkitdirectory> на синтетических File, повторный выбор, ошибки чтения.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { GameData } from "../src/core";
import { indexFileList, markDirectoryPicker, sourcesFromIndex, takePickedFiles } from "../src/ui/mods/files";
import { loadErrorReport, loadMods } from "../src/ui/mods/load";
import { reportView } from "../src/ui/mods/view";

const data = JSON.parse(readFileSync(new URL("../public/data/data.json", import.meta.url), "utf8")) as GameData;
const CONFIG = "$ITEM_ID 111\n$ITEM_NAME Test\n$ITEM_TYPE WORKSHOP_ITEMTYPE_BUILDING\n$OBJECT_BUILDING kopalnia\n";

/** File, как его отдаёт <input webkitdirectory>: путь — webkitRelativePath. */
const file = (rel: string, text = "x"): File => {
  const f = new File([text], rel.slice(rel.lastIndexOf("/") + 1));
  Object.defineProperty(f, "webkitRelativePath", { value: rel });
  return f;
};
const input = (files: File[]) => ({ files: files as ArrayLike<File> | null, value: "x" });
const roots = (files: File[]) => sourcesFromIndex(indexFileList(takePickedFiles(input(files)))).map((s) => [s.root, s.folder]);

describe("выбор папки: раскладки webkitRelativePath", () => {
  it("выбрана вся папка 784150", () => {
    expect(roots([file("784150/111/workshopconfig.ini"), file("784150/111/kopalnia/building.ini"), file("784150/222/workshopconfig.ini")])).toEqual([["784150/111", "111"], ["784150/222", "222"]]);
  });
  it("выбран один мод", () => {
    expect(roots([file("111/workshopconfig.ini"), file("111/kopalnia/building.ini"), file("111/previewimage.png")])).toEqual([["111", "111"]]);
  });
  it("вложенная раскладка (…/workshop/content/784150/…)", () => {
    expect(roots([file("content/784150/111/workshopconfig.ini"), file("content/784150/111/a/building.ini")])).toEqual([["content/784150/111", "111"]]);
  });
  it("файл без пути (плоский список): корень пустой", () => {
    const f = new File(["x"], "workshopconfig.ini");
    expect(sourcesFromIndex(indexFileList([f])).map((s) => s.root)).toEqual([""]);
  });
});

describe("выбор папки: input", () => {
  it("список копируется до сброса value; сброс позволяет выбрать ту же папку снова", () => {
    const files = [file("111/workshopconfig.ini")];
    const live = { files: files as ArrayLike<File> | null, value: "x" };
    // Как в браузере: сброс value очищает живой FileList.
    Object.defineProperty(live, "value", { get: () => "x", set: () => { live.files = []; } });
    const taken = takePickedFiles(live);
    expect(taken).toHaveLength(1);
    expect(live.files).toEqual([]);
  });
  it("нет files — пустой список, без исключения", () => {
    expect(takePickedFiles({ files: null, value: "" })).toEqual([]);
  });
  it("webkitdirectory и directory ставятся атрибутами (свойство webkitdirectory = \"\" было бы false)", () => {
    const attrs: Record<string, string> = {};
    markDirectoryPicker({ setAttribute: (k: string, v: string) => void (attrs[k] = v) });
    expect(attrs).toEqual({ webkitdirectory: "", directory: "" });
    expect(() => markDirectoryPicker(null)).not.toThrow();
  });
});

describe("ошибка чтения показывается пользователю", () => {
  const ctx = { data, previous: () => undefined, makeIcon: async () => undefined };
  it("config не читается — «ошибка разбора» с текстом, а не «нет workshopconfig.ini»", async () => {
    const [src] = sourcesFromIndex([{ path: "111/workshopconfig.ini", read: async () => { throw new Error("NotReadableError"); } }]);
    const { report } = await loadMods([src!], ctx);
    const v = reportView(report, "ru");
    expect(v.skipped.join()).toContain("NotReadableError");
  });
  it("исключение обхода/загрузки — отчёт с текстом ошибки", () => {
    const v = reportView(loadErrorReport(new Error("boom")), "ru");
    expect(v.skippedTitle).toBe("Пропущено: 1");
    expect(v.skipped[0]).toContain("boom");
  });
  it("мод читается с синтетических File", async () => {
    const files = [file("111/workshopconfig.ini", CONFIG)];
    const { report } = await loadMods(sourcesFromIndex(indexFileList(files)), ctx);
    expect(report.found).toBe(1);
    expect(report.skipped.map((s) => s.reason)).toEqual(["noBuildingIni"]);
  });
});
