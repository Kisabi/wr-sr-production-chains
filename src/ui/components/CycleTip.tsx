import type { Dict } from "../../i18n";
import type { CycleView } from "../vehicleRows";
import { Icon } from "./Icon";

/** Оборот всегда относится к одному заводу, темпы — ко всей строке цели. */
export function CycleTip({ t, cycle }: { t: Dict; cycle: CycleView }) {
  return (
    <div class="line-tip cycle-tip">
      <strong>{t.vehCycleOne} · {cycle.title}</strong>
      <table>
        <thead><tr>
          <th scope="col">{t.lineColModel}</th>
          {[t.lineColDay, t.vehCycleCol, t.lineColMonth, t.lineColYear].map(label => <th scope="col" class="num" key={label}>{label}</th>)}
        </tr></thead>
        <tbody>{cycle.models.map(m => (
          <tr key={m.model}>
            <th scope="row"><span class="named"><Icon icon={m.icon} alt="" size={20} /><span>{m.name}</span></span></th>
            <td class="num">{m.day}</td><td class="num">{m.count}</td><td class="num">{m.month}</td><td class="num">{m.year}</td>
          </tr>
        ))}</tbody>
      </table>
      <CycleMaterials t={t} cycle={cycle} />
    </div>
  );
}

export function CycleMaterials({ t, cycle }: { t: Dict; cycle: CycleView }) {
  return (
    <div class="line-tip cycle-materials">
      <table>
        <thead><tr><th scope="col">{t.vehCycleResources}</th><th scope="col" class="num">{t.lineColDay}</th><th scope="col" class="num">{t.vehCycleCol}</th></tr></thead>
        <tbody>{cycle.materials.map(m => (
          <tr key={m.name}>
            <th scope="row"><span class="named"><Icon icon={m.icon} alt="" size={20} /><span>{m.name}</span></span></th>
            <td class="num">{m.day}</td><td class="num">{m.cycle}</td>
          </tr>
        ))}</tbody>
      </table>
      <p class="muted">{t.vehCycleTotal}</p>
    </div>
  );
}
