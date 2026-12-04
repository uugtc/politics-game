import { governanceBaseline, type GovMetrics } from "@politics/content";
import type { FinanceForecast, GovIdeology, GovScore } from "@politics/protocol";
import type { GovernanceState } from "./types.js";
import { cityMetrics, clamp, metricKeys, repayment, revenue, upkeep } from "./helpers.js";

export function forecastFinance(s: GovernanceState): FinanceForecast {
  const loans = structuredClone(s.loans);
  const lastDebtYear = Math.max(0, ...loans.map((l) => l.yearsLeft));
  const lastConstructionYear = Math.max(0, ...s.projects.map((p) => Math.ceil(Math.max(0, p.completesAt - s.governanceSeconds) / s.config.yearSeconds)));
  // Include all committed repayments and construction, plus a debt-free steady year.
  const years = Math.max(1, lastDebtYear, lastConstructionYear) + 1;
  const rows: FinanceForecast["rows"] = [];
  let cash = s.cash, sustainableCash = s.cash, coverage = 1, minCash = cash;
  for (let year = 1; year <= years; year++) {
    let due = 0;
    for (const loan of loans) {
      if (loan.yearsLeft <= 0 || loan.remaining <= 0) continue;
      const principal = Math.min(loan.annualPrincipal, loan.remaining);
      due += principal + loan.remaining * loan.rate;
      loan.remaining = Math.max(0, loan.remaining - principal); loan.yearsLeft--;
    }
    const expenses = s.config.initialBaseExpense + upkeep(s, s.governanceSeconds + year * s.config.yearSeconds);
    const income = revenue(s);
    cash += income - expenses - due;
    minCash = Math.min(minCash, cash);
    const available = Math.max(0, sustainableCash + income - due);
    const funded = expenses > 0 ? clamp(available / expenses, 0, 1) : 1;
    coverage = Math.min(coverage, funded);
    sustainableCash += income - due - expenses * funded;
    rows.push({ year, revenue: income, expenses, repayment: due, cash, coverage: funded });
  }
  // Reserves can bridge repayments, but cannot fund an endless recurring deficit.
  const steadyExpense = s.config.initialBaseExpense + s.projects.reduce((n, p) => n + p.upkeep, 0);
  const structuralBalance = revenue(s) - steadyExpense;
  coverage = Math.min(coverage, steadyExpense > 0 ? clamp(revenue(s) / steadyExpense, 0, 1) : 1);
  return {
    rows, minCash, affordable: minCash >= -.00001 && structuralBalance >= -.00001, coverage, structuralBalance,
    debt: s.loans.reduce((n, l) => n + l.remaining, 0), annualRepayment: repayment(s), annualUpkeep: upkeep(s),
    annualBalance: revenue(s) - s.config.initialBaseExpense - upkeep(s) - repayment(s),
    sustainableMetrics: cityMetrics(s, coverage),
    assumptions: ["成立済みの税制・支出と手元資金だけで試算", "全残債の満期と完成後の維持費、返済後の恒常的な収支まで確認", "未成立の増税・借り換え・未実現の成長は含めない", "新たな災害なし。未完成事業の将来便益は現在の成果に加点しない"],
  };
}
export function objectiveScore(metrics: GovMetrics, ideology: GovIdeology): number {
  return metricKeys.reduce((n, k) => n + (ideology.weights[k] ?? 0) * clamp((metrics[k] - governanceBaseline[k]) / 25, -1, 1) * 100, 0);
}
export function scoreParty(s: GovernanceState, ideology: GovIdeology, forecast = forecastFinance(s)): GovScore {
  const rawMetrics = cityMetrics(s);
  const assessed = { ...rawMetrics };
  for (const k of metricKeys) assessed[k] = Math.min(rawMetrics[k], forecast.sustainableMetrics[k]);
  const raw = objectiveScore(rawMetrics, ideology), sustainable = objectiveScore(assessed, ideology);
  return { raw, sustainable, score: Math.round(Math.min(raw, sustainable) * 100) / 100, metrics: assessed };
}
