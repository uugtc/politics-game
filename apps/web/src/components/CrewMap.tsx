import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { PlayerView, SlotId } from "@politics/protocol";
const crew = [
  { id: "candidate", name: "候補者", icon: "🎤" },
  { id: "staff1", name: "1班", icon: "🤝" },
  { id: "staff2", name: "2班", icon: "🔎" },
] as const;
const labels: Record<string, string> = { speech: "演説中", outreach: "地域活動中", poll: "公約調査中", investigate: "不正調査中", recover: "信頼回復中", fundraise: "資金集め中" };
const MAP_VIEW = { width: 1000, height: 700 };
const NORTH_ANCHOR_Y = 196;
const ROAD_Y = 300;

function projectY(viewY: number, width: number, height: number) {
  const scale = Math.max(width / MAP_VIEW.width, height / MAP_VIEW.height);
  const overflowY = (MAP_VIEW.height * scale - height) / 2;
  return ((viewY * scale - overflowY) / Math.max(height, 1)) * 100;
}

// Keep station and factory markers inside the upper map art, below the district cards and above the dividing road.
function northMarkerY(width: number, height: number) {
  const art = projectY(NORTH_ANCHOR_Y, width, height);
  const cardBottom = 3.5 + Math.min(45, (210 / Math.max(height, 1)) * 100);
  const clearance = (14 / Math.max(height, 1)) * 100;
  const belowCard = cardBottom + clearance;
  const beforeRoad = projectY(ROAD_Y, width, height) - clearance;
  return Math.min(Math.max(art, belowCard), Math.max(belowCard, beforeRoad));
}

export default function CrewMap({ view }: { view: PlayerView }) {
  const mapRef = useRef<HTMLElement>(null);
  const [mapSize, setMapSize] = useState({ width: MAP_VIEW.width, height: MAP_VIEW.height });
  useLayoutEffect(() => {
    const element = mapRef.current;
    if (!element) return;
    const update = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width > 0 && height > 0) setMapSize({ width, height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const position = (id: string | null, index: number): [number, number] => {
    const district = view.catalog.districts.findIndex(d => d.id === id);
    if (district < 0) return [45 + index * 6, 52];
    const y = district < 2 ? northMarkerY(mapSize.width, mapSize.height) : 94;
    return [(district % 2 === 0 ? 13 : 67) + index * 8, y];
  };
  return <section ref={mapRef} className="map-crew" aria-label="自陣営の現在地">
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
