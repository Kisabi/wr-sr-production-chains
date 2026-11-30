import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** buildid из <папка игры>/../../appmanifest_784150.acf; нет файла или поля → undefined. */
export function gameBuild(gameRoot: string): string | undefined {
  const acf = join(dirname(dirname(gameRoot)), "appmanifest_784150.acf");
  if (!existsSync(acf)) return undefined;
  const m = /"buildid"\s+"(\d+)"/.exec(readFileSync(acf, "utf8"));
  return m ? m[1] : undefined;
}
