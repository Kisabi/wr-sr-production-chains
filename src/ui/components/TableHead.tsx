// Общие ячейки таблиц в стиле таблицы «Здания»: заголовок колонки с подсказкой и иконкой, ячейка «×N».
// Таблица «Здания» (Results.tsx) и «Нужды переработки» (WastePath.tsx).
import { Tip } from "./HoverCard";
import { Icon } from "./Icon";

/** Количество зданий: «×5» — знак умножения перед числом (для скринридера скрыт), чтобы читалось «×5 → выпуск …». «Итого» — сумма, без «×». */
export const CountCell = ({ c }: { c: string }) => (
  <td class="num">
    <span class="mul" aria-hidden="true">×</span>
    {c}
  </td>
);

/**
 * Заголовок колонки. Видимая подпись — text (или label, если иконки нет); иконка (игровая или SVG) — у работников, у названий
 * групп «Вода» и «Электричество» и в «Кратко» над подписью (stack). Полная подпись — в подсказке (Tip: наведение, фокус,
 * нажатие) и в aria-label. Подпись переносится внутри своей колонки фиксированной ширины и не налезает на соседние.
 */
export function Head({ label, hint, icon, svg, text, stack, grp, num = true, rowSpan, colSpan, group }: { label?: string; hint: string; icon?: string; svg?: () => preact.JSX.Element; text?: string; stack?: boolean; grp?: boolean; num?: boolean; rowSpan?: number; colSpan?: number; group?: boolean }) {
  const S = svg;
  const pic = icon ? <Icon icon={icon} alt="" size={20} /> : S ? <span class="th-svg"><S /></span> : null;
  const words = text ?? (pic ? undefined : label);
  const cls = [num ? "th-num" : "", grp ? "grp-end" : "", group ? "th-group" : ""].filter(Boolean).join(" ") || undefined;
  return (
    <th scope={group ? "colgroup" : "col"} class={cls} aria-label={hint} rowSpan={rowSpan} colSpan={colSpan}>
      <Tip class={stack ? "th-head th-stack" : "th-head"} text={hint} label={hint}>
        <span class="th-inner" aria-hidden="true">
          {pic}
          {words !== undefined && <span class="th-text">{words}</span>}
        </span>
      </Tip>
    </th>
  );
}

