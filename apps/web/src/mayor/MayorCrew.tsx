import { Portrait } from "./ElectionDesk";
import { contenders, type Contender } from "./contenders";
import { mayorIssueLabels } from "@politics/content";
import type { MayorPlayerView, MayorTaskKind } from "@politics/protocol";
import { workerCount, workEstimate } from "./campaign";

export const districtOrder = ["station-oldtown", "factory-riverside", "suburban", "hillside"];
const names: Record<MayorTaskKind, string> = {
  outreach: "地域活動",
  fundraise: "集金",
  poll: "公約調査",
  fieldInvestigate: "地域調査",
  financeInvestigate: "全市資金調査",
  advertise: "広告",
  bribe: "買収",
};
type Duty = MayorTaskKind | "candidate";
type Point = { x: number; y: number };
type Marker = {
  taskId?: string;
  phase: "idle" | "travel" | "work" | "continuous" | "paused";
  progress?: number | undefined;
  key: string;
  position: Point;
  moving: boolean;
  text: string;
  description: string;
  label: string;
  kind: Duty;
  district: string | null;
  detail: string;
  people: number;
};

function point(id: string | null, x: number, y: number): Point {
  const index = id ? districtOrder.indexOf(id) : -1;
  if (index < 0) return { x: 50, y: 50 };
  return { x: index % 2 ? 100 - x : x, y: index > 1 ? 100 - y : y };
}

function between(from: Point, to: Point, progress: number) {
  const fraction = Math.max(0, Math.min(1, progress));
  return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction };
}

export function crewPositions(view: MayorPlayerView, elapsed: number): Marker[] {
  const { action, location, tasks, research } = view.self;
  const target = action?.districtId ?? location;
  const travel = action && action.readyAt > elapsed;
  const destination = point(target, 35, 44);
  const position = travel
    ? between(
        point(location, 35, 44),
        destination,
        1 - (action.readyAt - elapsed) / Math.max(1, view.catalog.movement),
      )
    : destination;
  const place = view.districts.find((d) => d.id === target)?.label ?? "本部";
  const state = travel
    ? "移動中"
    : !action
      ? "待機"
      : action.kind === "speech"
        ? "演説中"
        : action.kind === "fundraise"
          ? "集金中"
          : "信用回復";
  const candidate: Marker = {
    key: "candidate",
    phase: !action ? "idle" : travel ? "travel" : "work",
    progress: !action
      ? undefined
      : travel
        ? 1 - (action.readyAt - elapsed) / Math.max(1, view.catalog.movement)
        : (elapsed - action.readyAt) / Math.max(1, action.endsAt - action.readyAt),
    position,
    moving: !!travel,
    text: state,
    label: "候補者",
    description: `候補者本人・${place}・${state}${action ? "・残り" + ((travel ? action.readyAt : action.endsAt) - elapsed) + "秒" : ""}`,
    kind: "candidate",
    district: target,
    people: 0,
    detail: travel
      ? action.readyAt - elapsed + "秒"
      : action?.kind === "speech"
        ? mayorIssueLabels[action.issue]
        : "",
  };
  const crews = new Map<string, Marker>();
  for (const task of tasks) {
    const { districtId: district, kind, issue, readyAt, startedAt } = task;
    const moving = readyAt > elapsed;
    const topic = kind === "outreach" || kind === "advertise" ? mayorIssueLabels[issue] : "";
    const key = [district, kind, topic, moving ? readyAt : "active", task.caseId].join("-");
    const people = workerCount(task) + (crews.get(key)?.people ?? 0);
    const label = names[kind];
    const area = view.districts.find((d) => d.id === district)?.label;
    const progress = (elapsed - startedAt) / Math.max(1, readyAt - startedAt);
    const work = research.find(
      (r) => r.key === (kind === "bribe" ? "bribe:" + task.caseId : kind + ":" + (district ?? "all")),
    );
    const timed = ["poll", "fieldInvestigate", "financeInvestigate", "bribe"].includes(kind);
    const estimate = timed ? workEstimate(kind, people, work) : undefined;
    const detail = moving
      ? `準備 ${readyAt - elapsed}秒`
      : kind === "bribe" && people < 10
        ? "中断中"
        : work
          ? `残り約${workEstimate(kind, people, work).remaining}秒`
          : topic;
    crews.set(key, {
      key,
      taskId: task.id,
      phase: moving ? "travel" : kind === "bribe" && people < 10 ? "paused" : timed ? "work" : "continuous",
      progress: moving ? progress : estimate?.progress,
      moving,
      label,
      kind,
      district,
      people,
      text: people + "人",
      detail,
      position: between(point(district, 32, 35), point(district, 20, 33), progress),
      description: `${area ? area + "・" : ""}${label} ${people}人・${moving ? "移動中" : "配置中"} ${detail}`,
    });
  }
  return [candidate, ...crews.values()];
}

// Props remain legible when the OS disables motion.
function Worker({ kind, text }: Marker) {
  const speaking = text === "演説中";
  const collecting = kind === "fundraise" || kind === "bribe" || text === "集金中";
  return (
    <svg
      className="crew-figure"
      aria-hidden="true"
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {speaking ? (
        <>
          <rect x="16" y="6" width="8" height="16" rx="4" fill="currentColor" />
          <path d="M11 16a9 10 0 0 0 18 0M20 26v7m-5 0h10" />
          <path className="crew-wave" d="M7 8v6m-4-4v2M33 8v6m4-4v2" />
        </>
      ) : collecting ? (
        <>
          <path d="M7 23h26v11H7ZM14 27h12" />
          <g className="crew-coin">
            <circle cx="20" cy="13" r="9" />
            <path d="m16 9 4 5 4-5m-4 5v4m-3-4h6" strokeWidth="1.8" />
          </g>
        </>
      ) : kind === "outreach" ? (
        <>
          <path d="M5 15h8l13-7v21l-13-7H5ZM13 15v7M8 23l3 9h5l-3-9" fill="currentColor" />
          <path className="crew-wave" d="M31 12l3-3m-3 9h5m-5 6 3 3" />
        </>
      ) : kind === "fieldInvestigate" || kind === "financeInvestigate" ? (
        <>
          <path d="M7 6h20v25H7ZM12 12h9M12 17h5" />
          <g className="crew-lens">
            <circle cx="24" cy="22" r="7" fill="white" />
            <path d="m29 27 6 6" strokeWidth="4" />
          </g>
        </>
      ) : kind === "advertise" ? (
        <>
          <rect x="4" y="8" width="32" height="21" rx="2" />
          <path d="M12 29v5m16-5v5M10 14h12" />
          <path className="crew-check" d="M10 21h20" />
        </>
      ) : kind === "candidate" ? (
        <>
          <circle cx="20" cy="13" r="7" fill="currentColor" />
          <path d="M7 33a13 10 0 0 1 26 0Z" fill="currentColor" />
        </>
      ) : (
        <>
          <rect x="9" y="7" width="22" height="28" rx="2" />
          <path d="M16 5h8v5h-8ZM15 28h10" />
          <path className="crew-check" d="m15 19 4 4 7-8" />
        </>
      )}
    </svg>
  );
}

function Piece({
  m,
  onInspect,
  person,
}: {
  person?: Contender;
  m: Marker;
  onInspect: (section: string) => void;
}) {
  return (
    <button
      type="button"
      className="inspect-crew"
      title={m.description + (m.phase === "continuous" ? "・継続中" : "")}
      onClick={() => onInspect(m.taskId ? "task-" + m.taskId : "candidate")}
    >
      <span
        role="img"
        aria-label={m.description}
        data-phase={m.phase}
        data-unit={m.key}
        data-moving={m.moving}
        className="mayor-piece"
      >
        {person ? <Portrait person={person} /> : <Worker {...m} />}
        <span className="unit-status" aria-hidden="true">
          {m.phase === "continuous" ? "∞" : m.phase === "travel" ? "»" : m.phase === "work" ? "▶" : "Ⅱ"}
        </span>
        {m.progress !== undefined && (
          <span className="unit-track" aria-hidden="true">
            <i style={{ width: Math.min(1, Math.max(0, m.progress)) * 100 + "%" }} />
          </span>
        )}
        <span>
          {m.label} {m.text}
          {m.detail && <em>{m.detail}</em>}
        </span>
      </span>
    </button>
  );
}

export default function MayorCrew({
  view,
  elapsed,
  onInspect,
}: {
  view: MayorPlayerView;
  elapsed: number;
  onInspect: (section: string) => void;
}) {
  const markers = crewPositions(view, elapsed);
  const candidate = markers[0]!;
  const activeRoutes = districtOrder.filter((id) =>
    markers.some((m) => m.district === id && m.moving && m.kind !== "candidate"),
  );
  return (
    <div className="mayor-crew" role="group" aria-label="自陣営の現在地">
      {activeRoutes.length > 0 && (
        <svg className="crew-routes" aria-hidden="true">
          {activeRoutes.map((id) => {
            const end = point(id, 20, 33);
            return (
              <g key={id}>
                <line x1="50%" y1="50%" x2={end.x + "%"} y2={end.y + "%"} stroke="white" strokeWidth="6" />
                <line
                  x1="50%"
                  y1="50%"
                  x2={end.x + "%"}
                  y2={end.y + "%"}
                  stroke="#163662"
                  strokeWidth="3"
                  strokeDasharray="7 5"
                />
              </g>
            );
          })}
        </svg>
      )}
      <div
        className="crew-site candidate-site"
        data-location={view.districts.find((d) => d.id === candidate.district)?.label ?? "本部"}
        style={{ left: candidate.position.x + "%", top: candidate.position.y + "%" }}
      >
        <Piece person={contenders(view).find((c) => c.self)!} m={candidate} onInspect={onInspect} />
      </div>
      {districtOrder.map((id) => {
        const units = markers.filter((m) => m.kind !== "candidate" && m.district === id).reverse();
        if (!units.length) return null;
        const anchor = units.length === 1 ? units[0]!.position : point(id, 25, 33);
        return (
          <div
            key={id}
            data-row={anchor.y > 50 ? "bottom" : "top"}
            data-side={anchor.x > 50 ? "right" : "left"}
            className={"crew-site staff-site" + (units.length > 1 ? " multiple" : "")}
            style={{ left: anchor.x + "%", top: anchor.y + "%" }}
          >
            {units.slice(0, 2).map((m) => (
              <Piece key={m.key} m={m} onInspect={onInspect} />
            ))}
            {units.length > 2 && (
              <button type="button" className="crew-extra" onClick={() => onInspect("tasks")}>
                ほか{units.length - 2}班
              </button>
            )}
          </div>
        );
      })}
      {markers
        .filter((m) => m.kind === "financeInvestigate")
        .map((m) => (
          <div key={m.key} className="city-crew">
            <Piece m={m} onInspect={onInspect} />
          </div>
        ))}
    </div>
  );
}
