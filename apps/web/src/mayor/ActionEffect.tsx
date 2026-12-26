import { useState, type ReactNode } from "react";
import GameDialog from "../components/GameDialog";
import Icon from "./Icon";
import { mayorIssueLabels, mayorIssues, type MayorIssue } from "@politics/content";
import type { MayorPlayerView, MayorTaskKind } from "@politics/protocol";
import { contactPreview, orderDuration } from "./campaign";

type Props = {
  view: MayorPlayerView;
  district: string;
  issue: MayorIssue;
  kind: MayorTaskKind | "speech" | "candidateFunds";
  count: number;
  delay: number;
  org?: string;
  status: ReactNode;
  locked: boolean;
};
const percent = (n: number) => (100 * n).toFixed(1) + "%";

export default function ActionEffect({ view, district, issue, kind, count, delay, org, status, locked }: Props) {
  const [help, setHelp] = useState(false);
  if (count <= 0 || !Number.isInteger(count)) return null;
  if (kind === "poll" || kind === "fieldInvestigate" || kind === "financeInvestigate" || kind === "bribe") {
    const { people, seconds } = orderDuration(view, kind, district, count);
    const organization = view.catalog.organizations.find((o) => o.id === org);
    const outcome = {
      poll: `地区の${mayorIssues.length}争点の関心度と${view.catalog.policies.length}施策の賛否が判明。公約や演説の争点選びに使えます。`,
      fieldInvestigate:
        "この地区での買収・違法動員を調査。証拠を公表すると相手の信用は買収で−22、違法動員で−20。",
      financeInvestigate:
        "全市で相手の秘密援助を調査。証拠を公表すると相手は受領額を返還し、組織ごとに信用が低下。",
      bribe: `摘発時は信用−22・22ptの処分。到達係数 ${organization?.bribeReach}。住民ごとに支持計算の評価に加算（合計上限0.20）。票は確約されません。`,
    };
    return (
      <div className="order-effect">
        <strong>完了まで約{delay + seconds}秒</strong>　準備{delay}秒 ＋ 作業{seconds}秒
        {people !== count && <div>既存の調査と合流し、計{people}人で再準備</div>}
        <div>{outcome[kind]}</div>
      </div>
    );
  }
  const { before, after } = contactPreview(view, district, issue, kind, count);

  if (kind === "fundraise" || kind === "candidateFunds")
    return (
      <div className="order-effect">
        <div>
          寄付の接触係数{" "}
          <b>
            {percent(before.fundraising)} → {percent(after.fundraising)}
          </b>
        </div>
        <div>支持・認知・信用が高いほど寄付が増加。相手と共有する寄付余力は回復しません。</div>
      </div>
    );
  const { awareness, understanding } = view.districts.find((d) => d.id === district)!.selfReach;
  const row = (label: string, key: "awareness" | "understanding", now: number) => (
    <div className="effect-row">
      <span>{label}</span>
      <span>{percent(now)}</span>
      <span>{percent(now + (1 - now) * before[key])}</span>
      <b>{percent(now + (1 - now) * after[key])}</b>
      <i aria-hidden="true">
        <i style={{ width: percent(now + (1 - now) * after[key]) }} />
        <i style={{ width: percent(now + (1 - now) * before[key]) }} />
      </i>
    </div>
  );
  const policies = view.catalog.policies.filter((p) => p.issue === issue && view.self.pledges.includes(p.id));
  const poll = view.self.polls.filter((p) => p.districtId === district).at(-1);
  return (
    <div className="order-effect" aria-label="活動効果の試算">
      <div className="effect-row">
        <button type="button" onClick={() => setHelp(true)}>
          稼働1分後の試算 <Icon name="help" />
        </button>
        <span>現在</span>
        <span>現状維持</span>
        <span>指示後</span>
      </div>
      {row("候補者の認知度", "awareness", awareness)}
      {row(mayorIssueLabels[issue] + "の理解度", "understanding", understanding[issue])}
      {kind === "advertise" && (
        <div>
          {before.awareness === after.awareness
            ? "同じ広告枠への増員は効果なし"
            : "5人以上で1枠 · 増員しても掲載量は一定"}
        </div>
      )}
      <GameDialog
        open={help}
        onClose={() => setHelp(false)}
        title="伝える公約・数字の見方"
        status={status}
        locked={locked}
      >
        {policies.map((p) => {
          const result = poll?.policies.find((r) => r.id === p.id);
          return (
            <div key={p.id}>
              {p.label} {result && `（単独で賛成 ${percent(result.distribution[3]! + result.distribution[4]!)}）`}
            </div>
          );
        })}
        {!policies.length && <div>この分野の公約は現状維持です。</div>}
        現在はこの地区の自陣営の平均です。準備中の班も全員が稼働し、今の配置を維持した場合と指示を加えた場合を比較。準備時間・組織の支援補正・今後の公約や信用の変化は含みません。反対の多い公約は理解が進むと支持が下がることもあります。
      </GameDialog>
    </div>
  );
}
