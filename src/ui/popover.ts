// Поповер выбора ресурса цели: размер и положение. Чистые функции, без DOM — компонент (components/ResourcePopover.tsx)
// только замеряет кнопку и окно и выставляет результат.
// Правило (решение автора 2026-12-06, SPEC «Отображение»): ширина min(440, окно − 16), высота до min(70 % окна, 520) с прокруткой внутри;
// сразу под строкой цели, левым краем у левого края панели (шире панели и поверх соседних областей — нормально); не помещается
// снизу — над строкой; не помещается и так — прижимается к краю окна. На узком окне (< 900 px) — на всю ширину: слева 8 px.

/** Отступ от краёв окна, px. */
export const POP_EDGE = 8;
/** Зазор между строкой цели и поповером, px. */
export const POP_GAP = 4;
export const POP_MAX_WIDTH = 440;
export const POP_MAX_HEIGHT = 520;
/** Доля высоты окна, которую поповер не превышает. */
export const POP_MAX_VH = 0.7;
/** Окно уже этого — узкая раскладка (как у панели в CSS). */
export const POP_NARROW = 900;

export interface PopBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PopPlace {
  left: number;
  width: number;
  /** Высота, выше которой поповер прокручивается внутри. */
  maxHeight: number;
  /** Якорь сверху (поповер под строкой или прижат к краю окна) или снизу (над строкой): край у строки остаётся на месте, пока поповер растёт и сжимается. Задан один из двух. */
  top?: number;
  bottom?: number;
}

/** Ширина и предельная высота — зависят только от окна. */
export function popSize(view: { width: number; height: number }): { width: number; maxHeight: number } {
  return {
    width: Math.max(0, Math.min(POP_MAX_WIDTH, view.width - 2 * POP_EDGE)),
    maxHeight: Math.max(0, Math.min(view.height * POP_MAX_VH, POP_MAX_HEIGHT)),
  };
}

/**
 * Положение поповера.
 * anchor — кнопка-иконка строки цели; panelLeft — левый край панели; view — окно; contentHeight — полная высота содержимого
 * (замер при открытии, до прокрутки): по ней выбирается сторона, и она не меняется, пока человек сужает список поиском.
 */
export function placePopover(anchor: PopBox, panelLeft: number, view: { width: number; height: number }, contentHeight: number): PopPlace {
  const size = popSize(view);
  const left = view.width < POP_NARROW ? POP_EDGE : Math.max(POP_EDGE, Math.min(panelLeft, view.width - size.width - POP_EDGE));
  const height = Math.min(contentHeight, size.maxHeight);
  const below = view.height - anchor.bottom - POP_GAP - POP_EDGE;
  const above = anchor.top - POP_GAP - POP_EDGE;
  if (height <= below) return { left, width: size.width, maxHeight: size.maxHeight, top: anchor.bottom + POP_GAP };
  if (height <= above) return { left, width: size.width, maxHeight: size.maxHeight, bottom: view.height - anchor.top + POP_GAP };
  // Ни сверху, ни снизу целиком не помещается: у края окна (поповер может прикрыть строку), не выше окна за вычетом отступов.
  const fit = Math.max(0, view.height - 2 * POP_EDGE);
  const h = Math.min(height, fit);
  return {
    left,
    width: size.width,
    maxHeight: Math.min(size.maxHeight, fit),
    top: Math.max(POP_EDGE, Math.min(anchor.bottom + POP_GAP, view.height - h - POP_EDGE)),
  };
}

/** Кнопка ушла из окна (прокрутка страницы): поповер закрывается. */
export const anchorOutOfView = (anchor: PopBox, view: { height: number }): boolean => anchor.bottom < 0 || anchor.top > view.height;
