import type { MayorPlayerView, PlayerView } from "@politics/protocol";
import { contenders, type Contender } from "./contenders";

export function Portrait({ person }: { person: Contender }) {
  const i = person.seat - 1;
  return <span aria-hidden="true" className="desk-photo" style={i < 4 ? {
    backgroundImage: "url(/mayor/portraits.webp)",
    backgroundPosition: (i % 2 ? "100%" : "0%") + (i < 2 ? " 0%" : " 100%"),
  } : { backgroundColor: person.color }}>{i >= 4 && person.seat}</span>;
}

export function ElectionDesk({ view, result }: { view: MayorPlayerView; result: PlayerView["result"] }) {
  const roster = contenders(view);
  const votes = (c: Contender) => result?.votes[c.id] ?? 0;
  const total = roster.reduce((sum, c) => sum + votes(c), 0);
  const winners = roster.filter(c => result?.winners.includes(c.id));
  return <header className="result-desk">
    <h1>開票結果</h1>
    <p>{result?.reason !== "vote" ? result?.message : winners.length > 1
      ? winners.map(c => c.name).join("・") + " が同票"
      : winners[0]?.self ? "当選しました" : winners[0]?.name + " が当選しました"}</p>
    {result?.reason === "vote" && <div className="result-race">
      {roster.sort((a,b) => votes(b) - votes(a)).map(c =>
        <div key={c.id} style={{ color: c.color }}>
          <Portrait person={c}/>
          <strong>{c.name}{c.self && "（自分）"}</strong>
          {result.winners.includes(c.id) && <b>{winners.length > 1 ? "同票" : "当選"}</b>}
          <span>{votes(c).toLocaleString()} 票</span>
          <i aria-hidden="true" style={{ width: (total ? votes(c) / total * 100 : 0) + "%" }} />
        </div>)}
      <small>バーは候補者の得票合計に占める割合</small>
    </div>}
  </header>;
}
