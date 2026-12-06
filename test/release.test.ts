import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const topVersion = (md: string) => /^## (\d+\.\d+\.\d+) /m.exec(md)?.[1];

describe("релиз: версия из одного источника — package.json", () => {
  const { version } = JSON.parse(read("package.json")) as { version: string };
  it("package-lock.json совпадает с package.json", () => {
    const lock = JSON.parse(read("package-lock.json")) as { version: string; packages: Record<string, { version: string }> };
    expect(lock.version).toBe(version);
    expect(lock.packages[""]!.version).toBe(version);
  });
  it("верхняя запись обоих ченджлогов — текущая версия", () => {
    expect(topVersion(read("CHANGELOG.md"))).toBe(version);
    expect(topVersion(read("CHANGELOG.ru.md"))).toBe(version);
  });
  it("текст релиза GitHub назван по версии", () => {
    expect(read(`docs/release-${version}.md`).startsWith(`# v${version} `)).toBe(true);
  });
});
