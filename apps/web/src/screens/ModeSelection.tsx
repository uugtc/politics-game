import "./mode-selection.css";

export type GameMode = "selection" | "mayor" | "governance";

/** Explicit mode URLs and existing invitation links bypass the selector. */
export function resolveGameMode(search: string, governanceEnabled: boolean): GameMode {
  const query = new URLSearchParams(search);
  const mode = query.get("mode");
  if (mode === "governance") return governanceEnabled ? "governance" : "selection";
  if (mode === "mayor" || query.has("match")) return "mayor";
  return "selection";
}

export default function ModeSelection({ governanceEnabled = false }: { governanceEnabled?: boolean }) {
  return (
    <main className="mode-selection">
      <header className="mode-masthead">
        <div className="brand-lockup">
          <span className="seal" aria-hidden="true">川</span>
          <span><b>川瀬市</b><small>都市政治シミュレーション</small></span>
        </div>
        <span className="mode-edition">GAME MODES / 01</span>
      </header>

      <section className="mode-intro">
        <p className="eyebrow">KAWASE CITY · POLITICAL GAME</p>
        <h1>街の未来を、<br />あなたの選択で。</h1>
        <p>ゲームモードを選んで、川瀬市の政治に参加しよう。</p>
      </section>

      <section className="mode-grid" aria-label="ゲームモード">
        <article className="mode-card mode-card-mayor">
          <div className="mode-card-top">
            <span className="mode-number">01 / ELECTION</span>
            <span className="mode-status available">プレイ可能</span>
          </div>
          <svg className="mode-illustration" viewBox="0 0 360 132" aria-hidden="true">
            <path d="M0 116H360" stroke="currentColor" strokeWidth="1" opacity=".35"/>
            <path d="M83 54v62h194V54M70 54l110-39 110 39H70Z" fill="#fff" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
            <path d="M112 64v42m34-42v42m68-42v42m34-42v42M79 110h202" stroke="currentColor" strokeWidth="10"/>
            <path d="M166 116V90h28v26" fill="#96c6c9" stroke="currentColor" strokeWidth="2"/>
            <circle cx="180" cy="39" r="10" fill="#f4ce76" stroke="currentColor" strokeWidth="2"/>
            <path d="M22 116V90h30v26M306 116V90h30v26" fill="#b4d7d9" stroke="currentColor" strokeWidth="2"/>
          </svg>
          <h2>市長選</h2>
          <p>公約と選挙活動を組み立て、支持を集めて市長の座を勝ち取ろう。</p>
          <div className="mode-meta"><span>2人対戦</span><span>約20分</span><span>リアルタイム</span></div>
          <a className="mode-action mode-primary" href="?mode=mayor">市長選をはじめる <span aria-hidden="true">→</span></a>
        </article>
        <article className={`mode-card mode-card-governance${governanceEnabled ? "" : " is-unavailable"}`}>
          <div className="mode-card-top">
            <span className="mode-number">02 / GOVERNANCE</span>
            <span className={`mode-status ${governanceEnabled ? "available" : "upcoming"}`}>{governanceEnabled ? "プレイ可能" : "開発中"}</span>
          </div>
          <svg className="mode-illustration" viewBox="0 0 360 132" aria-hidden="true">
            <path d="M0 116H360" stroke="currentColor" strokeWidth="1" opacity=".35"/>
            <path d="M43 116V60l40-20 40 20v56M140 116V23h80v93M237 116V61l40-21 40 21v55" fill="#fff" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
            <path d="M158 42h13m18 0h13m-44 19h13m18 0h13m-44 19h13m18 0h13M62 75h42m-42 18h42m152-18h42m-42 18h42" stroke="currentColor" strokeWidth="6"/>
            <path d="M173 116V97h14v19" fill="currentColor"/>
          </svg>
          <h2>都市政治運営</h2>
          <p>選挙から議会、政策実現まで。複数政党で交渉しながら街の未来をつくる。</p>
          <div className="mode-meta"><span>1〜4人</span><span>議会・政策</span><span>都市運営</span></div>
          {governanceEnabled
            ? <a className="mode-action mode-primary" href="?mode=governance">都市政治運営をはじめる <span aria-hidden="true">→</span></a>
            : <button className="mode-action mode-disabled" disabled>開発中・選択不可</button>}
        </article>
      </section>
      <footer className="mode-footer">川瀬市 — 架空の都市を舞台にした政治シミュレーション</footer>
    </main>
  );
}
