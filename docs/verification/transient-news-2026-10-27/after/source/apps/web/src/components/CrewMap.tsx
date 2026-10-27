import type { CSSProperties } from "react";
import type { PlayerView, SlotId } from "@politics/protocol";
const crew = [
  { id: "candidate", name: "候補者", icon: "🎤" },
  { id: "staff1", name: "1班", icon: "🤝" },
  { id: "staff2", name: "2班", icon: "🔎" },
] as const;
const labels: Record<string, string> = { speech: "演説中", outreach: "地域活動中", poll: "公約調査中", investigate: "不正調査中", recover: "信頼回復中", fundraise: "資金集め中" };
export default function CrewMap({ view }: { view: PlayerView }) {
  const position = (id: string | null, index: number): [number, number] => {
    const district = view.catalog.districts.findIndex(d => d.id === id);
    if (district < 0) return [45 + index * 6, 52];
    return [(district % 2 === 0 ? 13 : 67) + index * 8, district < 2 ? 47 : 94];
  };
  return <section className="map-crew" aria-label="自陣営の現在地">
    <span className="map-headquarters">本部</span>
    {crew.map((person, index) => {
      const slot = view.self.slots[person.id as SlotId];
      const a = slot.action;
      const moving = a?.stage === "moving";
      const from = position(slot.location, index);
      const to = position(moving ? a.districtId ?? null : slot.location, index);
      const progress = moving && a.endsAt !== null
        ? Math.max(0, Math.min(1, (view.elapsed - a.startedAt) / Math.max(1, a.endsAt - a.startedAt))) : 1;
      const x = from[0] + (to[0] - from[0]) * progress;
      const y = from[1] + (to[1] - from[1]) * progress;
      const districtName = view.catalog.districts.find(d => d.id === (moving ? a.districtId : slot.location))?.label ?? "本部";
      const state = moving ? `${districtName}へ移動中` : a ? `${labels[a.kind] ?? "活動中"}（${districtName}）` : `${districtName}で待機中`;
      return <span key={person.id} className={`map-person ${a ? "is-active" : ""}`} data-crew={person.id} data-stage={a?.stage ?? "idle"}
        style={{ left: `${x}%`, top: `${y}%`, "--crew-color": ["#117f86", "#87599b", "#b16d16"][index] } as CSSProperties}
        role="img" aria-label={`${person.name}：${state}`} title={`${person.name}：${state}`}>
        <span aria-hidden="true">{person.icon}</span><small>{person.name}{moving ? " →" : a ? " ●" : ""}</small>
      </span>;
    })}
  </section>;
}
