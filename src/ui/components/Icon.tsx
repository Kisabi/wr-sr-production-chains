// Иконка ресурса или здания из public/icons. Нет файла — нейтральный квадрат того же размера.
import { useState } from "preact/hooks";

interface Props {
  /** Путь относительно public, как в data.json ("icons/resources/steel.webp"), или data:-URL (иконка мода из браузера). */
  icon?: string;
  /** Название — alt картинки. */
  alt: string;
  size?: number;
}

export const isWorkerIcon = (path?: string) => path === "icons/resources/workers.webp";

export function Icon({ icon, alt, size = 20 }: Props) {
  if (isWorkerIcon(icon)) return <span class="worker-icon" style={{ width: size, height: size }} role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={!alt}><WorkerIcon /></span>;
  if (!icon) return <span class="icon-placeholder" style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true" />;
  return <img class="icon" src={icon.startsWith("data:") ? icon : import.meta.env.BASE_URL + icon} width={size} height={size} alt={alt} loading="lazy" decoding="async" />;
}

/** Путь крупной иконки модели (карточка): icons/models/x.webp → icons/models-lg/x.webp; другой путь — без изменений. */
export const largeModelIcon = (icon: string): string => icon.replace(/^icons\/models\//, "icons/models-lg/");

/**
 * Иконка модели для карточки: пока крупная (192 px, icons/models-lg) не загрузилась, показана малая (icons/models, 96 px);
 * крупная появляется поверх. Нет крупной (404) — остаётся малая.
 */
export function LargeIcon({ icon, alt, size }: { icon?: string; alt: string; size: number }) {
  const [ready, setReady] = useState<string | null>(null);
  if (!icon) return <Icon icon={icon} alt={alt} size={size} />;
  const big = largeModelIcon(icon);
  const loaded = ready === big;
  return (
    <span class="icon-stack" style={{ width: `${size}px`, height: `${size}px` }}>
      {/* Превью прозрачное: после загрузки крупной мелкую убираем, иначе она просвечивает. */}
      {!loaded && <Icon icon={icon} alt={alt} size={size} />}
      {big !== icon && (
        <img class="icon icon-lg" style={{ opacity: loaded ? 1 : 0 }} src={import.meta.env.BASE_URL + big} width={size} height={size} alt="" decoding="async"
          onLoad={() => setReady(big)} />
      )}
    </span>
  );
}

// Пиктограммы интерфейса: цвет — currentColor, задаётся CSS.
const svg = (d: string, fill = false) => () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"}
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d={d} />
  </svg>
);

export const SunIcon = svg("M12 4V2m0 20v-2m8-8h2M2 12h2m13.66-5.66 1.41-1.41M4.93 19.07l1.41-1.41m0-11.32L4.93 4.93m14.14 14.14-1.41-1.41M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z");
export const MoonIcon = svg("M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z");
export const SystemIcon = svg("M4 5h16v11H4zM9 20h6m-3-4v4");
export const ChevronIcon = svg("m6 9 6 6 6-6");
/** Панель ввода свёрнута: «развернуть» (ползунки). */
export const SlidersIcon = svg("M4 6h10m4 0h2M4 12h4m4 0h8M4 18h12m4 0h0M16 4v4M10 10v4M18 16v4");
/** Свернуть панель в полосу (стрелка влево к краю). */
export const CollapseLeftIcon = svg("M11 6 5 12l6 6M19 6l-6 6 6 6");
/** Закрепить панель рядом со схемой. */
export const PinIcon = svg("M9 4h6l-1 6 4 4H6l4-4-1-6Zm3 10v6");
/** Сохранённые цепочки (папка). */
export const FolderIcon = svg("M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z");
export const FactoryIcon = svg("M3 21V10l5 3V10l5 3V6l3-3h3v18H3Zm4-4h2m4 0h2");
export const WorkerIcon = svg("M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10a7 7 0 0 1 14 0");
export const BoltIcon = svg("M13 2 4 14h7l-1 8 9-12h-7l1-8Z");
export const BookIcon = svg("M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14");
export const DropIcon = svg("M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12Z");
export const WarnIcon = svg("M12 3 2 21h20L12 3Zm0 7v5m0 3v.01");
/** «Уже есть»: ящик (свой запас). */
export const BoxIcon = svg("M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Zm0 0 9 4.5 9-4.5M12 12v9");
/** «Импорт»: стрелка внутрь. */
export const ImportIcon = svg("M3 12h13m-5-5 5 5-5 5M21 4v16");
/** «Полная мощность»: стрелка прибора до упора. */
export const GaugeFullIcon = svg("M3 17a9 9 0 0 1 18 0M12 17l6-5");
/** «По потребности»: стрелка прибора посередине. */
export const GaugeDemandIcon = svg("M3 17a9 9 0 0 1 18 0M12 17l-2-7");
/** Мусор: урна (если в данных нет иконки смешанных отходов). */
export const WasteIcon = svg("M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v6m4-6v6");
/** Часы: «за день» (МВт·ч в день) в шапке таблицы «Здания». */
export const ClockIcon = svg("M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z");
