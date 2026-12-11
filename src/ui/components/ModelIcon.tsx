// Иконка модели техники с карточкой при наведении (итерация 3, п. 4–5): ряд завода в панели, колонка «Выпуск» линии.
// Карточку даёт контекст ModelCardContext (App кладёт в него vehCardOf); без контекста — просто иконка.
import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { Dict } from "../../i18n";
import type { VehicleCard } from "../vehicleCard";
import { useHoverCard } from "./HoverCard";
import { Icon } from "./Icon";
import { VehicleCardView } from "./VehicleCard";

export const ModelCardContext = createContext<((id: string) => VehicleCard | null) | null>(null);

export function ModelIcon({ t, model, icon, size, card }: { t: Dict; model: string; icon?: string | undefined; size: number; card?: VehicleCard | null }) {
  const lookup = useContext(ModelCardContext);
  const c = card !== undefined ? card : (lookup?.(model) ?? null);
  const hover = useHoverCard(() => (c ? <VehicleCardView t={t} c={c} /> : null), false);
  const trigger = hover.trigger as unknown as Record<string, unknown>;
  return (
    <>
      <span class="model-icon" {...(c ? trigger : { ref: trigger.ref })}>
        <Icon icon={icon} alt="" size={size} />
      </span>
      {c ? hover.card : null}
    </>
  );
}
