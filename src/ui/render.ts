// Перенос view model в DOM. Никаких расчётов и форматирования здесь нет.
import type { Dict } from "../i18n";
import type { BuildingRow, Cell, FlowRow, ViewModel } from "./viewModel";

type Child = Node | string;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Partial<Record<string, string>> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

const td = (c: string | Cell, cls?: string) =>
  typeof c === "string" ? el("td", { class: cls }, c) : el("td", { class: cls, title: c.title }, c.text);

function buildingTr(r: BuildingRow, total = false): HTMLTableRowElement {
  return el(
    "tr",
    { class: total ? "total" : undefined },
    el(total ? "th" : "td", total ? { scope: "row" } : {}, r.name),
    td(r.count, "num"),
    td(r.workers, "num"),
    td(r.water, "num"),
    td(r.processMW, "num"),
    td(r.totalMW, "num"),
    td(r.totalMWh, "num"),
  );
}

function buildingsTable(vm: ViewModel, t: Dict): HTMLElement {
  const head = [t.colBuilding, t.colCount, t.colWorkers, t.colWater, t.colProcessMW, t.colTotalMW, t.colTotalMWh];
  const table = el(
    "table",
    {},
    el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, ...vm.buildings.map((r) => buildingTr(r))),
    el("tfoot", {}, buildingTr(vm.total, true)),
  );
  return el("div", { class: "table-wrap" }, table);
}

function flowTable(title: string, rows: FlowRow[], t: Dict): HTMLElement {
  const body =
    rows.length === 0
      ? el("p", { class: "muted" }, t.none)
      : el(
          "div",
          { class: "table-wrap" },
          el(
            "table",
            { class: "flows" },
            el("thead", {}, el("tr", {}, el("th", { scope: "col" }, t.colResource), el("th", { scope: "col" }, t.colPerDay))),
            el("tbody", {}, ...rows.map((r) => el("tr", {}, el("td", {}, r.name), td(r.perDay, "num")))),
          ),
        );
  return el("section", { class: "flow" }, el("h3", {}, title), body);
}

/** Результат расчёта: предупреждения, «Здания», «Импорт», «Излишки». */
export function renderResults(container: HTMLElement, vm: ViewModel, t: Dict): void {
  const parts: Node[] = [];
  if (vm.warnings.length > 0) parts.push(el("ul", { class: "warnings" }, ...vm.warnings.map((w) => el("li", {}, w))));
  parts.push(el("h2", {}, t.buildingsTitle));
  parts.push(vm.buildings.length > 0 ? buildingsTable(vm, t) : el("p", { class: "muted" }, t.noBuildings));
  parts.push(el("div", { class: "flows-row" }, flowTable(t.importsTitle, vm.imports, t), flowTable(t.surplusTitle, vm.surplus, t)));
  container.replaceChildren(...parts);
}

export function renderMessage(container: HTMLElement, text: string, error = false): void {
  container.replaceChildren(el("p", { class: error ? "error" : "muted", role: error ? "alert" : undefined }, text));
}

export function renderHow(container: HTMLElement, t: Dict): void {
  container.replaceChildren(
    el("details", { class: "how" }, el("summary", {}, t.howTitle), el("ul", {}, ...[t.how1, t.how2, t.how3, t.how4, t.how5].map((s) => el("li", {}, s)))),
  );
}

export function renderFooter(container: HTMLElement, t: Dict, steamUrl: string): void {
  const a = el("a", { href: steamUrl, target: "_blank", rel: "noopener" }, t.steam);
  container.replaceChildren(el("p", {}, `${t.footer} `, a), el("p", {}, t.takedown));
}
