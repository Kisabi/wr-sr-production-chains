import type { Dict } from "../../i18n";
import { BoltIcon, Icon, WorkerIcon } from "./Icon";

export function UtilityMetrics({ t, values, powerIcon }: {
  t: Dict; values: { workers: string; mw: string; mwh: string }; powerIcon?: string;
}) {
  return (
    <div class="processing-metrics">
      <span><WorkerIcon /><span class="sr-only">{t.colWorkers} </span>{values.workers}</span>
      <span>{powerIcon ? <Icon icon={powerIcon} alt="" size={16} /> : <BoltIcon />}
        {values.mw} {t.unitMW}
      </span>
      <span>{values.mwh} {t.summaryPowerMWhUnit}</span>
    </div>
  );
}
