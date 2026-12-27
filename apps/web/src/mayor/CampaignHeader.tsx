import { headerContenders } from "./contenders";
import { Portrait } from "./ElectionDesk";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MayorCommand, MayorPlayerView, PlayerView } from "@politics/protocol";
import { cityOutlook, resourceChanges, staffing } from "./campaign";
import { clock } from "./Operations";
import { mayorIssueLabels } from "@politics/content";
import { credibilityTone, fundsTone, timerTone } from "./stockTone";

type Props = { view: MayorPlayerView; elapsed: number; remaining: number };
export function useResourceEffects(view: MayorPlayerView, elapsed: number) {
  const { funds, credibility } = view.self;
  const previous = useRef({ elapsed, funds, credibility });
  const [event, setEvent] = useState<{ at: number; changes: ReturnType<typeof resourceChanges> }>();
  useEffect(() => {
    const next = { elapsed, funds, credibility };
    const changes = resourceChanges(previous.current, next);
    previous.current = next;
    if (changes.length) setEvent({ at: elapsed, changes });
  }, [elapsed, funds, credibility]);
  useEffect(() => {
    if (!event) return;
    const timeout = window.setTimeout(() => setEvent(undefined), 2400);
    return () => window.clearTimeout(timeout);
  }, [event]);
  return event && (
    <span className="resource-effects" key={event.at} role="status">
      {event.changes.map(({ name, delta, unit }) => (
        <span key={name} data-gain={delta > 0}>{name} {delta > 0 ? "+" : "−"}{Math.abs(delta)}{unit}</span>
      ))}
    </span>
  );
}

export function CampaignHeader({ view, elapsed, remaining, timer, effects, seats }: Props & { timer?: ReactNode; effects?: ReactNode; seats?: PlayerView["candidates"] }) {
  const latest = cityOutlook(view, elapsed);
  const [history, setHistory] = useState<{ last: typeof latest; prior: typeof latest | undefined }>({
    last: latest,
    prior: undefined,
  });
  useEffect(() => {
    if (latest.at !== history.last.at) {
      setHistory({ last: latest, prior: latest.at === history.last.at + 30 ? history.last : undefined });
    }
  }, [latest.at, history.last.at]);
  const { free, total } = staffing(view, elapsed);
  const roster = headerContenders(view, seats);
  return (
    <header className="campaign-hud">
      <h1>川瀬市長選</h1>
      <section aria-label="全市の公開支持率" className="desk-score">
        {roster.map((c) => {
          const current = latest.shares[c.id]!;
          const prior = history.last.at === latest.at ? history.prior?.shares[c.id] : undefined;
          const delta = current - (prior ?? current);
          return (
            <div key={c.id} className="desk-runner" data-self={c.self || undefined} style={{ color: c.color }}>
              <Portrait person={c} />
              <span>
                <span className="desk-name" title={c.name}>
                  {c.name}
                </span>
                {c.self && <span className="desk-self"><span>自分</span></span>}
                {c.bot && <span className="desk-self">bot</span>}
                <strong>{(current / 10).toFixed(1)}%</strong>
              </span>
              {!!delta && (
                <small key={latest.at} aria-label="前回比" data-gain={delta > 0}
                  className="support-shift" data-large={Math.abs(delta) >= 5}>
                  {delta > 0 ? "▲" : "▼"}
                  {(Math.abs(delta) / 10).toFixed(1)}
                </small>
              )}
            </div>
          );
        })}
        <span className="desk-neutral">
          無支持 <b>{(latest.undecided / 10).toFixed(1)}%</b>
        </span>
      </section>
      <div className="campaign-stock" aria-label="陣営の資源">
        {effects}
        <span data-stock="funds" data-tone={fundsTone(view.self.funds)}>
          資金 <b>{view.self.funds.toFixed(1)}</b> pt
        </span>
        <span data-stock="credibility" data-tone={credibilityTone(view.self.credibility)}>
          信用 <b>{view.self.credibility}</b>
        </span>
        <span data-stock="staff">
          待機 <b>{free}</b> / {total}人
        </span>
      </div>
      {timer ?? (
        <div className="mayor-countdown" data-tone={timerTone(remaining)}>
          投票まで <b>{clock(remaining)}</b>
        </div>
      )}
    </header>
  );
}

export function Bulletin({
  view,
  elapsed,
  send,
}: Omit<Props, "remaining"> & { send: (c: MayorCommand, label: string) => void }) {
  const [open, setOpen] = useState(false);
  const notices = view.self.notices;
  const latest = notices.at(-1);
  const news = view.news.map((n) => n.label + " · " + mayorIssueLabels[n.issue] + "への関心上昇");
  const count = notices.length + news.length;
  useEffect(() => {
    if (!count) setOpen(false);
  }, [count]);
  return (
    <div className="campaign-feed">
      <button type="button" disabled={!count} aria-expanded={open && count > 0} onClick={() => setOpen(!open)}>
        <b>{latest ? "重要 " + notices.length : news.length ? "速報" : "情勢"}</b>
        <span role="status">
          {(latest && latest.text + (news.length ? " ／ 速報 " + news.at(-1) : "")) ??
            news.at(-1) ??
            "支持率は30秒ごとに更新"}
        </span>
        {!!count && <span>{open ? "閉じる" : "一覧 " + count}</span>}
      </button>
      <small>次回更新 {30 - (elapsed % 30)}秒</small>
      {open && count > 0 && (
        <aside aria-label="通知とニュース">
          {notices
            .slice()
            .reverse()
            .map((n) => (
              <p key={n.id}>
                {clock(n.at)}　{n.text}{" "}
                <button onClick={() => send({ type: "mayorDismiss", id: n.id }, "通知を確認")}>確認</button>
              </p>
            ))}
          {news.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </aside>
      )}
    </div>
  );
}
