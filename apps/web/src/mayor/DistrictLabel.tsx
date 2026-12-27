import { DistrictIcon } from "./Icon";
import { mayorIssueLabels } from "@politics/content";
import type { MayorPlayerView } from "@politics/protocol";
import { demographicProfile, workerCount } from "./campaign";
import { contenders } from "./contenders";

export function DistrictLabel({
  view,
  district: d,
  elapsed,
  onDetails,
}: {
  onDetails: () => void;
  view: MayorPlayerView;
  district: MayorPlayerView["districts"][number];
  elapsed: number;
}) {
  const roster = contenders(view);
  const { standout } = demographicProfile(view, d);
  const tasks = view.self.tasks.filter((t) => t.districtId === d.id);
  const assigned = tasks.reduce((n, t) => n + workerCount(t), 0);
  const moving = tasks.reduce((n, t) => n + (t.readyAt > elapsed ? workerCount(t) : 0), 0);
  const rivals = roster.filter((c) => !c.self);
  const ads = roster.map((c) => ({ c, slots: c.advertisements.filter((a) => a.districtId === d.id).length }));
  return (
    <span className="district-label" data-multi={roster.length > 2}>
      <span id={"label-" + d.id} className="district-top">
        <strong><DistrictIcon id={d.id} />{d.label}</strong>{" "}
        <span className="district-activity">
          {rivals.map((c) => (
            <span key={c.id}>
              {c.label}の動き {d.activity[c.id]}
            </span>
          ))}
        </span>
      </span>
      <button className="area-info" aria-label={d.label + "の詳細"} aria-haspopup="dialog" onClick={onDetails}>
        詳細 ›
      </button>
      <span className="district-race">
        {roster.map((c) => (
          <b key={c.id} style={{ color: c.color }}>
            <span>{c.label}</span> {Math.round(d.support[c.id]! * 100)}%
          </b>
        ))}
        <small>無支持 {Math.round(d.abstention * 100)}%</small>
      </span>
      <span className="district-meter" aria-hidden="true">
        {roster.map((c) => (
          <i key={c.id} style={{ flex: d.support[c.id], background: c.color }} />
        ))}
        <i style={{ flex: d.abstention }} />
      </span>
      <span className="district-trait">
        {Math.round(d.population).toLocaleString()}人　{standout.label} {standout.percent}%
      </span>
      {assigned > 0 && (
        <span className="mayor-map-info">
          <span>自陣営 {assigned}人</span>
          {moving > 0 && <span>準備中 {moving}人</span>}
        </span>
      )}
      {rivals.map(
        (c) =>
          c.speech?.districtId === d.id && (
            <small className="district-publicity" key={c.id} style={{ color: c.color }}>
              {c.label}演説　{mayorIssueLabels[c.speech.issue]}
            </small>
          ),
      )}
      {ads.some((a) => a.slots) && (
        <small className="district-publicity">
          広告{" "}
          {ads
            .filter((a) => a.slots)
            .map((a) => a.c.label + a.slots + "枠")
            .join("　")}
        </small>
      )}
    </span>
  );
}
