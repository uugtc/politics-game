import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ElectionResult, PlayerView } from "@politics/protocol";
import Results from "../src/screens/Results.js";

function view(result: ElectionResult, candidateId = "a"): PlayerView {
  return {
    candidateId,
    catalog: {
      cityName: "川瀬市",
      districts: [
        {
          id: "station",
          label: "駅前",
          description: "",
          populationShare: 1,
          groups: [],
        },
      ],
      organizations: [],
    },
    candidates: [
      { id: "a", name: "青木" },
      { id: "b", name: "紅林" },
    ],
    result,
    review: null,
    persistence: "saved",
  } as unknown as PlayerView;
}

function result(
  partial: Partial<ElectionResult> & Pick<ElectionResult, "reason" | "winners">,
): ElectionResult {
  return {
    votes: { a: 1200, b: 800 },
    districts: { station: { a: 1200, b: 800 } },
    abstention: 100,
    message: "開票が確定しました。",
    ...partial,
  };
}

function markup(state: PlayerView) {
  return renderToStaticMarkup(
    createElement(Results, { view: state, leaveMatch: () => {} }),
  );
}

describe("results hero", () => {
  it("announces a win with an exclamation and a victory banner", () => {
    const html = markup(view(result({ reason: "vote", winners: ["a"] })));
    expect(html).toContain('<h1>当選</h1>');
    expect(html).toContain("当選、おめでとうございます！");
    expect(html).not.toContain("当選、おめでとうございます。");
    expect(html).toContain('class="result-hero victory"');
    expect(html).not.toContain("result-stamp");
  });

  it("announces a loss in plain words on a defeat banner", () => {
    const html = markup(
      view(result({ reason: "vote", winners: ["b"] }), "a"),
    );
    expect(html).toContain('<h1>落選</h1>');
    expect(html).toContain("今回は当選に届きませんでした。");
    expect(html).not.toContain("選挙が終わりました");
    expect(html).toContain('class="result-hero defeat"');
  });

  it("keeps a tie distinct from a win or a loss", () => {
    const html = markup(
      view(
        result({
          reason: "vote",
          winners: ["a", "b"],
          message: "同票のため引き分けです。",
        }),
      ),
    );
    expect(html).toContain('<h1>同票</h1>');
    expect(html).toContain("同票のため引き分けです。");
    expect(html).toContain('class="result-hero draw"');
  });

  it("labels an invalid match without a winner", () => {
    const html = markup(
      view(
        result({
          reason: "invalid",
          winners: [],
          message: "両陣営の切断により無効試合です。",
        }),
      ),
    );
    expect(html).toContain('<h1>無効試合</h1>');
    expect(html).toContain("両陣営の切断により無効試合です。");
    expect(html).toContain('class="result-hero invalid"');
  });
});
