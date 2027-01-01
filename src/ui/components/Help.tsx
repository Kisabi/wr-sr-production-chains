import { useLayoutEffect, useRef } from "preact/hooks";
import type { Dict } from "../../i18n";

import { BookIcon } from "./Icon";

export function HelpLink({ t, topic }: { t: Dict; topic: "staff" | "scheme" | "stats" }) {
  const label = { staff: t.helpStaff, scheme: t.schemeExport, stats: t.helpSupply }[topic];
  return (
    <a class="topic-link" href={"#help-" + topic} aria-label={t.howTitle + ": " + label}>
      <BookIcon />{label}
    </a>
  );
}

interface Topic {
  id: string;
  title: string;
  answer: string;
  example: string;
  limit: string;
  details?: [string, string[]][];
}

export function helpTopics(t: Dict): Topic[] {
  return [
    { id: "start", title: t.helpStart, answer: t.helpStartText, example: t.helpStartExample, limit: t.helpStartLimit,
      details: [[t.helpEvidence, [t.how12]]] },
    { id: "demand", title: t.helpDemand, answer: t.helpDemandText, example: t.helpDemandExample, limit: t.helpDemandLimit,
      details: [[t.howGroupBuildings, [t.how1, t.how3, t.how10, t.how9, t.howForestry]]] },
    { id: "mining", title: t.helpMining, answer: t.helpMiningText, example: t.helpMiningExample, limit: t.helpMiningLimit,
      details: [[t.howGroupModes, [t.howModes]], [t.helpDeposits, [t.how13, t.how6]]] },
    { id: "staff", title: t.helpStaff, answer: t.helpStaffText, example: t.helpStaffExample, limit: t.helpStaffLimit,
      details: [[t.helpStaffLink, [t.how2, t.howProfessors]]] },
    { id: "vehicles", title: t.howGroupVehicles, answer: t.helpVehiclesText, example: t.helpVehiclesExample, limit: t.helpVehiclesLimit,
      details: [[t.helpLine, [t.howVehicles1, t.howVehicles2, t.howVehicles3]]] },
    { id: "utilities", title: t.helpUtilities, answer: t.helpUtilitiesText, example: t.helpUtilitiesExample, limit: t.helpUtilitiesLimit,
      details: [[t.howGroupWater, [t.how5, t.how11, t.how8, t.how7]], [t.howGroupPower, [t.how4]], [t.helpConnections, [t.howConnect, t.howConnectUtilities]]] },
    { id: "waste", title: t.howGroupWaste, answer: t.helpWasteText, example: t.helpWasteExample, limit: t.helpWasteLimit,
      details: [[t.helpWasteSources, [t.howWaste]], [t.helpTreatment, [t.howWastePath]]] },
    { id: "scheme", title: t.helpScheme, answer: t.helpSchemeText, example: t.helpSchemeExample, limit: t.helpSchemeLimit },
    { id: "stats", title: t.helpStats, answer: t.helpStatsText, example: t.helpStatsExample, limit: t.helpStatsLimit,
      details: [[t.helpStockLink, [t.statsAutofillHint, t.statsExportFreeHint, t.stockHint]]] },
    { id: "storage", title: t.helpStorage, answer: t.helpStorageText, example: t.helpStorageExample, limit: t.helpStorageLimit,
      details: [[t.howGroupStorage, [t.how14, t.howMods]]] },
  ];
}

export function Help({ t, hash }: { t: Dict; hash: string }) {
  const topics = helpTopics(t);
  const topic = hash === "#help" ? topics[0] : topics.find(x => hash === "#help-" + x.id);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [hash]);
  return (
    <main class="settings-layout help-page">
      <div class="help-head"><h2>{t.howTitle}</h2><a class="btn btn-sm" href="#calc">{t.helpBack}</a></div>
      <div class="help-layout">
        <nav class="settings-nav" aria-label={t.helpContents}>
          <div>
            <h3 class="settings-nav-title">{t.helpContents}</h3>
            <ul>{topics.map(item => (
              <li key={item.id}><a href={"#help-" + item.id} aria-current={item === topic ? "true" : undefined}>{item.title}</a></li>
            ))}</ul>
          </div>
        </nav>
        <label class="settings-jump">{t.helpContents}
          <select value={topic?.id ?? ""} onChange={e => { location.hash = "#help-" + e.currentTarget.value; }}>
            {!topic && <option value="" disabled>{t.helpContents}</option>}
            {topics.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <article class="box help-article" key={hash} aria-labelledby="help-topic">
          <h3 id="help-topic" ref={heading} tabIndex={-1}>{topic?.title ?? t.helpUnknown}</h3>
          {topic && <>
            <p>{topic.answer}</p>
            <div class="help-example"><strong>{t.helpExample}</strong><p>{topic.example}</p></div>
            <p><strong>{t.helpLimit}. </strong>{topic.limit}</p>
            {topic.details?.map(([title, paragraphs], i) => (
              <details key={i}>
                <summary>{title}</summary>
                {paragraphs.flatMap(text => text.split("\n")).map((text, j) => <p key={j}>{text}</p>)}
              </details>
            ))}
            {topic.id === "stats" && <a class="help-link" href="#settings-stats">{t.statsTitle}</a>}
          </>}
        </article>
      </div>
    </main>
  );
}
