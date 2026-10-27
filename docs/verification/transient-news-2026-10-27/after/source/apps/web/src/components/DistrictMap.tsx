import CrewMap from "./CrewMap";
import type { Issue, PlayerView } from "@politics/protocol";
import "./city-board.css";

const ISSUE_LABEL: Record<Issue, string> = {
  development: "まちづくり",
  transit: "交通",
  service: "生活サービス",
};

const DISTRICT_LABEL: Record<string, string> = {
  "station-oldtown": "駅前地区",
  "factory-riverside": "工場地区",
  suburban: "住宅地区",
  hillside: "丘陵地区",
};

export default function DistrictMap({
  view,
  selectedId,
  onSelect,
  onDetails,
  onReport,
}: {
  view: PlayerView;
  selectedId: string;
  onSelect: (id: string) => void;
  onDetails?: (districtId: string) => void;
  onReport?: (districtId: string) => void;
}) {
  const outlook = new Map(
    view.outlook.districts.map((district) => [district.id, district]),
  );
  const selected = view.catalog.districts.find(
    (district) => district.id === selectedId,
  );
  const selectedPoll = [...view.self.polls]
    .reverse()
    .find((poll) => poll.districtId === selectedId);

  return (
    <section className="city-board" aria-labelledby="district-map-title">
      <div className="city-board-heading">
        <div>
          <h2 id="district-map-title">4つの地区</h2>
        </div>
        <span className="city-board-updated">
          情勢 {formatTime(view.outlook.at)} 更新
        </span>
      </div>

      <div className="city-board-map">
        <svg
          className="city-board-art"
          viewBox="0 0 1000 700"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <pattern
              id="city-board-grid"
              width="58"
              height="58"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M58 0H0V58"
                fill="none"
                stroke="#d7dfc8"
                strokeWidth="2"
              />
            </pattern>
            <pattern
              id="city-board-roofs"
              width="42"
              height="42"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M4 4h15v13H4zM25 21h13v15H25z"
                fill="#e9b99a"
                opacity=".7"
              />
            </pattern>
          </defs>
          <rect width="1000" height="700" fill="#e9ecd9" />
          <rect
            width="1000"
            height="700"
            fill="url(#city-board-grid)"
            opacity=".7"
          />
          <path
            d="M0 95C195 75 246 194 393 238s238 7 340 35 151 145 267 181v246H0Z"
            fill="#d5e6d7"
          />
          <path
            d="M-30 570C144 449 223 457 359 493s237 139 387 92 200-176 287-192"
            fill="none"
            stroke="#f8f3df"
            strokeWidth="65"
          />
          <path
            d="M-30 570C144 449 223 457 359 493s237 139 387 92 200-176 287-192"
            fill="none"
            stroke="#d2bea0"
            strokeWidth="4"
            strokeDasharray="18 15"
          />
          <path
            d="M-35 308C118 287 179 331 314 352s236-11 337 7 188 67 390 45"
            fill="none"
            stroke="#f8f3df"
            strokeWidth="48"
          />
          <path
            d="M-35 308C118 287 179 331 314 352s236-11 337 7 188 67 390 45"
            fill="none"
            stroke="#d2bea0"
            strokeWidth="3"
            strokeDasharray="14 12"
          />
          <path
            d="M600-20c-5 144 56 214 43 323s-65 147-40 245 74 116 88 185"
            fill="none"
            stroke="#a8cfd0"
            strokeWidth="72"
          />
          <path
            d="M600-20c-5 144 56 214 43 323s-65 147-40 245 74 116 88 185"
            fill="none"
            stroke="#d9eeeb"
            strokeWidth="6"
          />
          <path
            d="M72 88q96-52 186 4t-5 132q-86 62-170 2T72 88M740 83q108-51 171 22t-20 133q-108 32-159-38t8-117M86 514q100-68 192 3t-24 125q-103 44-164-22t-4-106M744 484q91-57 171 6t-16 122q-102 41-158-18t3-110"
            fill="#b8d3a2"
            stroke="#9ebc8a"
            strokeWidth="4"
          />
          <g fill="url(#city-board-roofs)" stroke="#c99d81" strokeWidth="3">
            <path d="M125 180h82v44h-82zM238 135h66v59h-66zM91 378h89v49H91zM221 390h61v67h-61z" />
            <path d="M744 220h79v49h-79zM857 277h70v51h-70zM735 390h93v48h-93zM865 398h55v59h-55z" />
            <path d="M145 530h80v48h-80zM282 553h66v54h-66zM739 540h94v46h-94zM877 537h65v58h-65z" />
          </g>
          <g fill="#839f6c" opacity=".95">
            <circle cx="95" cy="109" r="14" />
            <circle cx="126" cy="101" r="11" />
            <circle cx="193" cy="237" r="13" />
            <circle cx="805" cy="126" r="13" />
            <circle cx="843" cy="119" r="10" />
            <circle cx="928" cy="200" r="14" />
            <circle cx="114" cy="554" r="13" />
            <circle cx="178" cy="618" r="11" />
            <circle cx="815" cy="573" r="13" />
            <circle cx="923" cy="609" r="11" />
          </g>
          <g fill="#fbf8ed" stroke="#d0c8b5" strokeWidth="3">
            <path d="M449 318h49v79h-49zM505 291h56v106h-56zM565 331h38v66h-38z" />
          </g>
          <g fill="#b77d5e">
            <path d="m449 318 24-18 25 18zM505 291l28-21 28 21zM565 331l18-15 20 15z" />
          </g>
          <g fill="#f5f0df" stroke="#a5ad8c" strokeWidth="3">
            <circle cx="422" cy="439" r="17" />
            <circle cx="590" cy="464" r="17" />
            <circle cx="390" cy="273" r="17" />
          </g>
        </svg>

        {view.catalog.districts.map((district, index) => {
          const status = outlook.get(district.id);
          const isActive = selectedId === district.id;
          const poll = [...view.self.polls]
            .reverse()
            .find((entry) => entry.districtId === district.id);
          const activity = view.candidates.flatMap((candidate) => {
            const side = candidate.id === view.candidateId ? "自分" : "相手";
            return [
              ...(candidate.speech?.districtId === district.id
                ? [
                    {
                      key: `${candidate.id}-speech`,
                      label: `${side}の演説 · ${ISSUE_LABEL[candidate.speech.issue]}`,
                    },
                  ]
                : []),
              ...(candidate.advertising?.districtId === district.id
                ? [
                    {
                      key: `${candidate.id}-ad`,
                      label: `${side}の${candidate.advertising.intensity === "focused" ? "集中広告" : "広告"} · ${ISSUE_LABEL[candidate.advertising.issue]}`,
                    },
                  ]
                : []),
            ];
          });
          const support = status?.support;
          const selfShare = support?.[view.candidateId];
          const abstention = status?.abstentionShare;
          const shareReady =
            support !== undefined &&
            selfShare !== undefined &&
            Number.isFinite(selfShare) &&
            Number.isFinite(abstention);
          const ownShare = Number.isFinite(selfShare) ? selfShare! : 0;
          const abstentionValue = Number.isFinite(abstention) ? abstention! : 0;
          const otherShare = support
            ? Math.max(
                0,
                Object.entries(support).reduce(
                  (total, [candidateId, value]) =>
                    total + (candidateId === view.candidateId ? 0 : value),
                  0,
                ),
              )
            : 0;
          return (
            <article
              className={`city-board-district city-board-district-${index + 1} ${isActive ? "is-selected" : ""} ${poll ? "has-poll" : ""}`}
              key={district.id}
            >
              <button
                type="button"
                className="city-board-selector"
                onClick={() => onSelect(district.id)}
                aria-pressed={isActive}
                aria-label={`${DISTRICT_LABEL[district.id] ?? district.label}、${status?.status ?? "更新待ち"}。${shareReady ? `自分 ${percent(ownShare)}%、相手 ${percent(otherShare)}%、無支持 ${percent(abstentionValue)}%。` : "支持率は更新待ち。"}${activity.map((item) => item.label).join("。")}。この地区を選択`}
              >
                <span className="city-board-card-main">
                  <DistrictLandmark districtId={district.id} />
                  <span className="city-board-title-stack">
                    <span className="city-board-name">
                      {DISTRICT_LABEL[district.id] ?? district.label}
                    </span>
                    <span
                      className={`city-board-status ${status?.status === "自分優勢" ? "status-own" : status?.status === "相手優勢" ? "status-opponent" : "status-close"}`}
                    >
                      {status?.status ?? "更新待ち"}
                    </span>
                  </span>
                  <span className="city-board-population">
                    {Math.round(district.populationShare * 100)}%
                    <small>人口</small>
                  </span>
                </span>
                <span className="city-board-card-bottom">
                  <VoteDonut
                    ready={shareReady}
                    own={ownShare}
                    opponent={otherShare}
                    abstention={abstentionValue}
                  />
                </span>
                <span className="city-board-activity" aria-label="地区での活動">
                  {activity.length ? (
                    activity.map((item) => (
                      <span
                        key={item.key}
                        className={`city-board-activity-item ${item.label.startsWith("自分") ? "is-own" : "is-opponent"}`}
                      >
                        <i aria-hidden="true" />
                        {item.label
                          .replace("自分の", "自 ")
                          .replace("相手の", "相 ")
                          .replace("まちづくり", "開発")
                          .replace("生活サービス", "生活")}
                      </span>
                    ))
                  ) : (
                    <span className="city-board-quiet">活動なし</span>
                  )}
                </span>
              </button>
              {poll && onReport ? (
                <button
                  type="button"
                  className="city-board-poll-link"
                  onClick={() => onReport(district.id)}
                  aria-label={`${DISTRICT_LABEL[district.id] ?? district.label}の公約調査の結果`}
                >
                  調査済
                </button>
              ) : null}
            </article>
          );
        })}

        <CrewMap view={view} />
        <div className="city-board-river-label" aria-hidden="true">
          川瀬川
        </div>
      </div>

      <div className="city-board-footer">
        <div>
          <span className="city-board-selected-label">選択中の地区</span>
          <strong>
            {selected
              ? (DISTRICT_LABEL[selected.id] ?? selected.label)
              : "地区を選択"}
          </strong>
        </div>
        <div className="city-board-footer-actions">
          {onReport ? (
            <button
              type="button"
              className="city-board-secondary"
              onClick={() => selectedPoll && onReport(selectedId)}
              disabled={!selectedPoll}
            >
              {selectedPoll ? "公約調査の結果" : "調査結果なし"}
            </button>
          ) : null}
          {onDetails ? (
            <button
              type="button"
              className="city-board-primary"
              onClick={() => onDetails(selectedId)}
              disabled={!selected}
            >
              地区の詳細
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function VoteDonut({
  ready,
  own,
  opponent,
  abstention,
}: {
  ready: boolean;
  own: number;
  opponent: number;
  abstention: number;
}) {
  const radius = 15.4;
  const circumference = 2 * Math.PI * radius;
  const values = [own, opponent, abstention].map((value) =>
    Math.max(0, Math.min(1, value)),
  );
  let offset = 0;
  return (
    <span
      className="city-board-donut-wrap"
      role="img"
      aria-label={
        ready
          ? `自分 ${percent(own)}%、相手 ${percent(opponent)}%、無支持 ${percent(abstention)}%`
          : "支持率は更新待ち"
      }
    >
      <span className="city-board-donut-chart">
        <svg
          className="city-board-donut"
          viewBox="0 0 36 36"
          aria-hidden="true"
        >
          <circle
            className="city-board-donut-track"
            cx="18"
            cy="18"
            r={radius}
          />
          {ready
            ? values.map((value, index) => {
                const dash = value * circumference;
                const circle = (
                  <circle
                    key={index}
                    className={`city-board-donut-segment segment-${index}`}
                    cx="18"
                    cy="18"
                    r={radius}
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += dash;
                return circle;
              })
            : null}
        </svg>
        <span className="city-board-donut-center">
          {ready ? `${percent(own)}%` : "待ち"}
        </span>
      </span>
      <span className="city-board-donut-values" aria-hidden="true">
        {ready ? (
          <>
            <span>
              <i className="is-own" />
              自分 {percent(own)}%
            </span>
            <span>
              <i className="is-opponent" />
              相手 {percent(opponent)}%
            </span>
            <span>
              <i className="is-abstention" />
              無支持 {percent(abstention)}%
            </span>
          </>
        ) : (
          <span>支持率 更新待ち</span>
        )}
      </span>
    </span>
  );
}

function DistrictLandmark({ districtId }: { districtId: string }) {
  const label = DISTRICT_LABEL[districtId] ?? "地区";
  return (
    <svg
      className={`city-board-landmark landmark-${districtId}`}
      viewBox="0 0 64 42"
      role="img"
      aria-label={`${label}のランドマーク`}
    >
      {districtId === "station-oldtown" ? (
        <g>
          <path
            d="M5 34h54M8 39h48M15 34l-4 5m15-5-4 5m16-5-4 5m16-5-4 5"
            fill="none"
            stroke="#65766f"
            strokeWidth="2"
          />
          <path
            d="M16 31V12L32 4l16 8v19z"
            fill="#f4d6ad"
            stroke="#9b7257"
            strokeWidth="2"
          />
          <path
            d="M13 13h38M23 19h5v12h-5zm12 0h5v12h-5z"
            fill="none"
            stroke="#7b6656"
            strokeWidth="2"
          />
          <circle cx="32" cy="10" r="3" fill="#d0805f" />
        </g>
      ) : null}
      {districtId === "factory-riverside" ? (
        <g>
          <path
            d="M7 36V20l13 8V17l14 10V14l22 7v15z"
            fill="#d89371"
            stroke="#925d48"
            strokeWidth="2"
          />
          <path
            d="M14 31h6v5h-6zm13 0h6v5h-6zm13 0h6v5h-6zM44 9v13h7V5"
            fill="#f6e6c7"
            stroke="#925d48"
            strokeWidth="2"
          />
          <path
            d="M42 4q-5-3 0-5m7 4q6-4 1-7"
            fill="none"
            stroke="#9aa49a"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>
      ) : null}
      {districtId === "suburban" ? (
        <g>
          <path d="M5 37h54" stroke="#71886c" strokeWidth="2" />
          <path
            d="M7 24 19 13l13 11v13H7z"
            fill="#f4dcb9"
            stroke="#9a755c"
            strokeWidth="2"
          />
          <path
            d="m29 26 12-12 15 12v11H29z"
            fill="#f1c9a8"
            stroke="#9a755c"
            strokeWidth="2"
          />
          <path
            d="M15 29h7v8h-7zm22 0h7v8h-7z"
            fill="#d6e3dc"
            stroke="#88715e"
            strokeWidth="1.5"
          />
          <circle cx="10" cy="13" r="5" fill="#88aa7e" />
          <circle cx="54" cy="13" r="6" fill="#88aa7e" />
        </g>
      ) : null}
      {districtId === "hillside" ? (
        <g>
          <path
            d="M3 37 19 17l9 11L39 8l22 29z"
            fill="#9db582"
            stroke="#708969"
            strokeWidth="2"
          />
          <path d="m34 17 5-9 6 9-5-2z" fill="#f5f1df" />
          <path
            d="M31 36q10-5 14-13m-9 14q5-3 8-7"
            fill="none"
            stroke="#f2e2bd"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="13" cy="31" r="3" fill="#63835d" />
          <circle cx="51" cy="30" r="3" fill="#63835d" />
        </g>
      ) : null}
    </svg>
  );
}

function percent(value: number) {
  return Math.round(value * 100);
}

function formatTime(s: number) {
  return `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;
}
