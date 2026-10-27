import NewsPanel from "../components/NewsPanel";
import { useState } from "react";
import type { Issue, PlayerView, TimelineEntry } from "@politics/protocol";
import type { MatchConnection, PendingCommand } from "../network/client";
import ActionPanel from "../components/ActionPanel";
import DistrictMap from "../components/DistrictMap";
import InvestigationPanel from "../components/InvestigationPanel";
import { useCampaignNotices, type CampaignNotice } from "../components/useCampaignNotices";
import FundingPanel from "../components/FundingPanel";
import PolicyPanel from "../components/PolicyPanel";
import Timeline from "../components/Timeline";
import GameDialog from "../components/GameDialog";
import SurveyReport from "../components/SurveyReport";
import "./campaign-board.css";

const ISSUES: Record<Issue, string> = {
  development: "まちづくり",
  transit: "公共交通",
  service: "生活サービス",
};
type Panel = "policies" | "funding" | "investigation" | "notices" | "news" | "survey" | "district" | "timeline" | null;

export default function Campaign({
  view,
  connection,
  pending,
}: {
  view: PlayerView;
  connection: MatchConnection;
  pending: PendingCommand[];
}) {
  const [districtId, setDistrictId] = useState(
    view.catalog.districts[0]?.id ?? "",
  );
  const [panel, setPanel] = useState<Panel>(null);
  const [focusedEvent, setFocusedEvent] = useState<TimelineEntry | null>(null);
  const [mobilePanel, setMobilePanel] = useState("map");
  const { notices, unread, mark } = useCampaignNotices(view);
  const district = view.catalog.districts.find((d) => d.id === districtId);
  const outlook = view.outlook.districts.find((d) => d.id === districtId);
  const opponent = view.candidates.find((c) => c.id !== view.candidateId);
  const newsPriority: Record<string, number> = { news: 3, "news-medium": 2, "news-small": 1, "city-news": 0 };
  const latestNews = view.timeline.filter(e => e.kind in newsPriority).sort((a,b) => b.at-a.at || newsPriority[b.kind]! - newsPriority[a.kind]!)[0];
  const newsLabel: Record<string,string> = {news:"重要ニュース", "news-medium":"ニュース・中", "news-small":"ニュース・小", "city-news":"街の話題"};
  const lightNotice = [...view.self.notifications, ...view.timeline.filter(e => e.kind === "recover" && e.candidateId === view.candidateId)].sort((a,b) => b.at - a.at).find(e => ["complete", "fundraise", "recover"].includes(e.kind) && view.elapsed - e.at < 8);
  const investigationUnread = unread.filter(n => n.target === "investigation");
  const pollUnread = unread.filter(n => n.target === "survey");
  const fundingStatus = view.self.contract
    ? "受諾済み"
    : view.elapsed < view.catalog.funding.open
      ? `${formatTime(view.catalog.funding.open - view.elapsed)}後に受付`
      : view.elapsed <= view.catalog.funding.close
        ? "受付中"
        : "受付終了";
  const openReport = (id: string) => {
    setDistrictId(id);
    setPanel("survey");
    mark(unread.filter(n => n.target === "survey" && n.districtId === id));
  };
  const openInvestigation = () => { setPanel("investigation"); mark(investigationUnread); };
  const openNotice = (notice: CampaignNotice) => {
    if (notice.target === "investigation") openInvestigation();
    else if (notice.target === "survey" && notice.districtId) openReport(notice.districtId);
    else { setFocusedEvent(notice.entry); setPanel("timeline"); mark([notice]); }
  };
  const close = () => { setPanel(null); setFocusedEvent(null); };
  const locked = !connection.getSnapshot().connected;
  return (
    <main className="campaign-shell command-board">
      <header className="campaign-header board-header">
        <div className="board-brand">
          <span className="seal" aria-hidden="true">
            川
          </span>
          <div>
            <h1>
              {view.catalog.cityName} <span>選挙戦</span>
            </h1>
            <small>{view.catalog.scenarioLabel}</small>
          </div>
        </div>
        <div className="campaign-clock">
          <small>投票まで</small>
          <strong>{formatTime(view.remaining)}</strong>
        </div>
        <div className="board-resource">
          <small>選挙資金</small>
          <b>
            {view.self.funds.toFixed(1)}
            <span> pt</span>
          </b>
        </div>
        <div className="board-resource">
          <small>信用</small>
          <b>
            {view.self.credibility}
            <span> /100</span>
          </b>
          <meter
            min="0"
            max="100"
            value={view.self.credibility}
            aria-label="自分の信用"
          />
        </div>
        <div className="board-opponent">
          <small>対戦相手</small>
          <b>{opponent?.name ?? "相手陣営"}</b>
          <span>信用：{opponent?.credibility ?? "—"}</span>
        </div>
        <button
          className="surrender-button"
          onClick={() => {
            if (
              window.confirm(
                "降参すると、この試合はすぐに終了します。よろしいですか？",
              )
            )
              connection.send({ type: "surrender" }, "降参");
          }}
        >
          降参
        </button>
      </header>

      <nav className="board-toolbar" aria-label="選挙本部のメニュー">
        <span className="board-live">
          <i />
          選挙本部
        </span>
        <button
          onClick={() => setPanel("policies")}
          aria-label="両陣営の公約を開く"
        >
          <span aria-hidden="true">▤</span> 公約 <small>比較・変更</small>
        </button>
        <button
          className="board-funding-button"
          onClick={() => setPanel("funding")}
          aria-label={`資金援助を開く：${fundingStatus}`}
        >
          <span aria-hidden="true">◆</span> 資金援助 <b>{fundingStatus}</b>

        </button>
        <button onClick={openInvestigation} aria-label="不正調査を開く">
          <span aria-hidden="true">🔎</span> 不正調査
          {investigationUnread.length > 0 && <b className="notice-badge">未読 {investigationUnread.length}</b>}
          {view.self.evidence.some(e => !e.published) && <small>証拠あり</small>}
        </button>
        <button
          onClick={() => openReport(districtId)}
          aria-label="公約調査の結果を開く"
        >
          <span aria-hidden="true">▥</span> 公約調査{" "}
          <small>{pollUnread.length ? `未読 ${pollUnread.length}` : view.self.polls.length ? "結果を見る" : "未調査"}</small>
        </button>
        <button onClick={() => setPanel("timeline")}>
          <span aria-hidden="true">◷</span> 記録{" "}
          {pending.length > 0 && <b>{pending.length}件確認中</b>}
        </button>
      </nav>

      <div className="board-mobile-switch" aria-label="表示する画面">
        <button
          aria-pressed={mobilePanel === "map"}
          onClick={() => setMobilePanel("map")}
        >
          街の地図
        </button>
        <button
          aria-pressed={mobilePanel === "crew"}
          onClick={() => setMobilePanel("crew")}
        >
          陣営に指示
        </button>
      </div>
      <div className="board-main" data-mobile-panel={mobilePanel}>
        <DistrictMap
          view={view}
          selectedId={districtId}
          onSelect={setDistrictId}
          onDetails={(id) => {
            setDistrictId(id);
            setPanel("district");
          }}
          onReport={openReport}
        />
        <aside className="board-sidebar" aria-label="陣営本部">
          <ActionPanel
            view={view}
            connection={connection}
            districtId={districtId}
            pending={pending}
            completionNotices={unread.filter(n => n.slotId)}
            onCompletion={openNotice}
          />
          <section
            className="board-platform"
            aria-labelledby="board-platform-title"
          >
            <div className="board-section-heading">
              <h2 id="board-platform-title">いまの公約</h2>
              <button onClick={() => setPanel("policies")}>比較・変更 →</button>
            </div>
            {(Object.keys(ISSUES) as Issue[]).map((issue) => (
              <div className="board-policy" key={issue}>
                <span>{ISSUES[issue]}</span>
                <b>
                  {
                    view.catalog.policies.find(
                      (p) => p.id === view.self.policies[issue],
                    )?.label
                  }
                </b>
              </div>
            ))}
            {view.self.policyChange && (
              <p role="status">
                公約の変更中 · 残り{" "}
                {formatTime(view.self.policyChange.endsAt - view.elapsed)}
              </p>
            )}
          </section>
        </aside>
      </div>

      {unread.length > 0 && <section className="board-alerts" aria-label="未確認のお知らせ">
        <button className="notice-inbox" onClick={() => setPanel("notices")}>お知らせ <b>{unread.length}</b></button>
        {unread.slice(0, 2).map(notice => <button key={notice.id} className="board-report-alert" onClick={() => openNotice(notice)}>
          {notice.target === "investigation" ? "不正調査が完了" : notice.target === "survey" ? "公約調査が完了" : notice.entry.kind === "news" ? "重要ニュース" : notice.entry.kind === "news-medium" ? "注目ニュース" : "重要なお知らせ"}
          <span>{notice.entry.message}</span><b>{notice.target === "timeline" ? "確認する →" : "結果を見る →"}</b>
        </button>)}
      </section>}
      <footer className="board-news">
        <span className="board-news-label">{newsLabel[latestNews?.kind ?? "city-news"]}</span>
        <span className="board-news-message" role="status">{latestNews?.message ?? "街のニュースはここに届きます。地区の情勢を見て、陣営に指示を出しましょう。"}</span>
        {lightNotice && <span className="board-light-notice" role="status">✓ {lightNotice.message}</span>}
        <button onClick={() => setPanel("news")} aria-label="ニュースの影響を見る">影響を見る{view.news.active.length > 0 ? ` (${view.news.active.length})` : ""} →</button>
      </footer>
      <GameDialog open={panel === "news"} title="ニュースと街の関心" onClose={close} locked={locked}>
        <NewsPanel view={view} />
      </GameDialog>
      <GameDialog open={panel === "investigation"} title="不正調査" onClose={close} locked={locked}>
        <InvestigationPanel view={view} connection={connection} />
      </GameDialog>
      <GameDialog open={panel === "notices"} title="お知らせ" onClose={close} locked={locked}>
        <div className="notice-list">{notices.length ? notices.map(notice => <button key={notice.id} onClick={() => openNotice(notice)}>
          <small>{formatTime(notice.entry.at)} · {unread.some(n => n.id === notice.id) ? "未読" : "確認済み"}</small>
          <span>{notice.entry.message}</span><b>確認する →</b>
        </button>) : <p>お知らせはありません。</p>}</div>
      </GameDialog>

      <GameDialog
        open={panel === "policies"}
        title="両陣営の公約"
        onClose={close}
        locked={locked}
      >
        <div className="platform-comparison">
          {view.candidates.map((candidate) => (
            <section key={candidate.id}>
              <h3>
                {candidate.id === view.candidateId ? "自分" : "相手"} ·{" "}
                {candidate.name}
              </h3>
              {(Object.keys(ISSUES) as Issue[]).map((issue) => (
                <div key={issue}>
                  <small>{ISSUES[issue]}</small>
                  <b>
                    {view.catalog.policies.find(
                      (p) => p.id === candidate.policies?.[issue],
                    )?.label ?? "未公開"}
                  </b>
                </div>
              ))}
            </section>
          ))}
        </div>
        <PolicyPanel view={view} connection={connection} />
      </GameDialog>
      <GameDialog
        open={panel === "funding"}
        title="資金援助"
        onClose={close}
        locked={locked}
      >
        <FundingPanel view={view} connection={connection} />
      </GameDialog>
      <GameDialog
        open={panel === "survey"}
        title="公約調査"
        onClose={close}
        locked={locked}
      >
        <SurveyReport
          view={view}
          districtId={districtId}
          onDistrictChange={openReport}
        />
      </GameDialog>
      <GameDialog
        open={panel === "timeline"}
        title="選挙の記録"
        onClose={close}
        locked={locked}
      >
        <Timeline view={view} pending={pending} focusedEntry={focusedEvent} />
      </GameDialog>
      <GameDialog
        open={panel === "district"}
        title={`${district?.label ?? "地区"}の詳細`}
        onClose={close}
        locked={locked}
      >
        <section className="board-district-details">
          <p>{district?.description}</p>
          <div className="district-groups">
            {district?.groups.map((g) => (
              <span key={g.label}>{g.label}</span>
            ))}
          </div>
          <h3>現在の情勢</h3>
          <p>
            {outlook?.status} · 無支持層：{outlook?.abstention}
          </p>
          {outlook?.explanations.map((text) => (
            <p key={text}>{text}</p>
          ))}
          <p className="field-hint">地区内でも、公約への賛否は分かれます。</p>
          <button
            className="button button-primary"
            onClick={() => openReport(districtId)}
          >
            この地区の公約調査を見る
          </button>
        </section>
      </GameDialog>
    </main>
  );
}
function formatTime(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}
