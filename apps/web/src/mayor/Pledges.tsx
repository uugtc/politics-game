import { useEffect, useState } from "react";
import { mayorIssues, mayorIssueLabels, validateMayorPledges } from "@politics/content";
import type { MayorPlayerView } from "@politics/protocol";
export default function Pledges({ view, preparation, ready, onSave }: { view: MayorPlayerView; preparation: boolean; ready: boolean; onSave: (ids: string[]) => void }) {
  const [selected, setSelected] = useState(view.self.pledges);
  const saved = view.self.pledges.join("|");
  useEffect(() => setSelected([...view.self.pledges]), [saved]);
  const budget = validateMayorPledges(view.catalog, selected);
  const different = [...selected].sort().join("|") !== saved;
  const label = (id: string) => view.catalog.policies.find(p => p.id === id)?.label ?? id;
  const conflicts = view.catalog.policies.filter(p => selected.includes(p.id) && p.conflicts.some(id => selected.includes(id)));
  return <section className="mayor-pledges">
    <div className="mayor-section-heading"><div><span className="mayor-eyebrow">POLICY PLATFORM</span><h2>{preparation ? "重点公約を組み立てる" : "重点公約を見直す"}</h2><p>同じ分野から複数選べます。選ばない分野は現状維持です。</p></div>
      <div className={`mayor-budget ${budget.valid ? "" : "invalid"}`} aria-live="polite"><strong>{budget.spent} / {budget.available}</strong><span>政策予算 · {selected.length}件選択</span></div></div>
    <p className="mayor-note">政策予算は市の施策の財源です。広告や調査に使う選挙資金とは別です。</p>
    {conflicts.length > 0 && <p role="alert" className="mayor-error">両立できない公約：{conflicts.map(p => p.label).join("、")}</p>}
    {budget.spent > budget.available && <p role="alert" className="mayor-error">政策予算を超えています。公約を減らすか財源を確保してください。</p>}
    {view.self.pendingPledges && <p role="status" className="mayor-note">公約変更の準備中です。反映までの間は現在の公約が適用されます。</p>}
    <div className="mayor-policy-grid">{mayorIssues.map(issue => <fieldset key={issue} disabled={ready || !!view.self.pendingPledges}>
      <legend>{mayorIssueLabels[issue]}<small>{selected.some(id => view.catalog.policies.find(p => p.id === id)?.issue === issue) ? "重点施策あり" : "現状維持"}</small></legend>
      {view.catalog.policies.filter(p => p.issue === issue).map(p => <label className={`mayor-policy ${selected.includes(p.id) ? "selected" : ""}`} key={p.id}>
        <input type="checkbox" checked={selected.includes(p.id)} onChange={() => setSelected(ids => ids.includes(p.id) ? ids.filter(id => id !== p.id) : [...ids, p.id])} />
        <span><strong>{p.label}</strong><small>{p.description}</small><em>{p.cost < 0 ? `財源 +${-p.cost}` : `予算 ${p.cost}`} {p.conflicts.length ? ` · 両立不可：${p.conflicts.map(label).join("・")}` : ""}</em></span>
      </label>)}
    </fieldset>)}</div>
    <div className="mayor-policy-footer"><p>{preparation ? "相手の準備が完了すると、公約が同時に公開されます。" : "変更は60秒後に一括反映。信用−5、変更分野の理解を広げ直す必要があります。"}</p>
      <button className="mayor-primary" disabled={!budget.valid || ready || !!view.self.pendingPledges || (!preparation && !different)} onClick={() => onSave(selected)}>{preparation ? ready ? "準備完了・相手を待っています" : "公約を確定して準備完了" : "この公約へ変更する"}</button></div>
  </section>;
}
