import { useEffect, useRef, useState } from "react";
import type { PlayerView, TimelineEntry } from "@politics/protocol";
import type { PendingCommand } from "../network/client";

function sameTimelineEntry(a: TimelineEntry, b: TimelineEntry) {
  return (
    a.at === b.at &&
    a.kind === b.kind &&
    a.candidateId === b.candidateId &&
    a.message === b.message
  );
}

export default function Timeline({
  view,
  pending,
  focusedEntry = null,
}: {
  view: PlayerView;
  pending: PendingCommand[];
  focusedEntry?: TimelineEntry | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const focusedRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!focusedEntry) return;
    const frame = requestAnimationFrame(() => focusedRef.current?.scrollIntoView({ block: "center" }));
    return () => cancelAnimationFrame(frame);
  }, [focusedEntry]);
  const all = [...view.timeline, ...view.self.notifications].sort(
    (a, b) => b.at - a.at,
  );
  const entries = expanded || focusedEntry ? all : all.slice(0, 8);
  return (
    <section className="timeline-panel" aria-labelledby="timeline-heading">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">FIELD NOTES</p>
          <h2 id="timeline-heading">選挙の記録</h2>
        </div>
        <span className="count-pill">{all.length} 件</span>
      </div>
      {pending.length > 0 && (
        <div className="pending-list" aria-live="polite">
          <b>操作の確認中</b>
          {pending.map((item) => (
            <p key={item.commandId}>
              <span className="pending-dot" />
              {item.label} ·{" "}
              {item.status === "sending" ? "送信中" : "受付済み・反映待ち"}
            </p>
          ))}
        </div>
      )}
      {entries.length ? (
        <ol className="timeline-list">
          {entries.map((entry, index) => {
            const focused = focusedEntry && sameTimelineEntry(entry, focusedEntry);
            return (
            <li
              key={`${entry.at}-${entry.kind}-${index}`}
              ref={focused ? focusedRef : undefined}
              className={focused ? "timeline-entry-focused" : undefined}
              aria-current={focused ? "true" : undefined}
            >
              {entry.kind === "news" && <small className="timeline-news-type">重要ニュース · 争点への関心に影響</small>}
              {entry.kind === "news-small" && <small className="timeline-news-type">ニュース・小 · 注目が一時的に上昇</small>}
              {entry.kind === "news-medium" && <small className="timeline-news-type">ニュース・中 · 注目が一時的に上昇</small>}
              {entry.kind === "city-news" && <small className="timeline-news-type">街の話題 · 民意への影響なし</small>}
              <span className="timeline-time">{formatTime(entry.at)}</span>
              <span className="timeline-marker" aria-hidden="true" />
              <p>{entry.message}</p>
            </li>
            );
          })}
        </ol>
      ) : (
        <div className="timeline-empty">
          重要な知らせや活動記録はここに表示されます。
        </div>
      )}
      {all.length > 8 && !focusedEntry && (
        <button
          className="text-button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "最近の記録のみ表示" : "全ての記録を表示"}
        </button>
      )}
      <p className="persistence-status">
        {view.persistence === "saved"
          ? "記録は保存されています"
          : view.persistence === "pending"
            ? "試合記録の保存待ち"
            : "この端末での対戦確認用です。記録は再起動で消えます。"}
      </p>
    </section>
  );
}
function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
