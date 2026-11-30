// Заглушка сборки данных: только проверяет папку игры. Игру скрипт не изменяет.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const APP_ID = "784150";

function fail(message: string): never {
  console.error(`Ошибка: ${message}`);
  process.exit(1);
}

function isDir(path: string): boolean {
  return existsSync(path) && statSync(path).isDirectory();
}

// Как game_build в tools/extract.py вагонного сайта: ../../appmanifest_784150.acf
function gameBuild(gameRoot: string): string | null {
  const acf = join(dirname(dirname(gameRoot)), `appmanifest_${APP_ID}.acf`);
  if (!existsSync(acf)) return null;
  const m = /"buildid"\s+"(\d+)"/.exec(readFileSync(acf, "utf8"));
  return m ? m[1] : null;
}

const arg = process.argv[2];
if (!arg) {
  fail('не указан путь к папке игры.\nИспользование: npm run build-data -- "<путь к игре>"');
}

const gameRoot = resolve(arg);
const media = join(gameRoot, "media_soviet");
if (!isDir(gameRoot)) fail(`папка игры не найдена: ${gameRoot}`);
if (!isDir(media)) fail(`в папке игры нет media_soviet/: ${media}`);

for (const name of ["sovietEnglish.btf", "sovietRussian.btf"]) {
  console.log(`${name}: ${existsSync(join(media, name)) ? "найден" : "не найден"}`);
}
console.log(`buildid: ${gameBuild(gameRoot) ?? "не найден"}`);
console.log("Сборка данных пока не реализована (заглушка).");
