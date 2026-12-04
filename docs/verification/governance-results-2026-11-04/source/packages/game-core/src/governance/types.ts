import type {
  GovernanceConfig, GovernancePhase, GovBillView, GovEvent, GovIdeology, GovLeaderAction,
  GovLoan, GovMetrics, GovOffer, GovPledge, GovProject, GovScore, VoteChoice,
} from "@politics/protocol";
export interface GovernanceParty {
  id: string; name: string; color: string; ideology: GovIdeology; seats: number;
  credibility: number; pledges: GovPledge[]; scores: number[]; scoreHistory: GovScore[];
  supportFor: string | null; joinCoalition: boolean; isHuman: boolean; connected: boolean;
  disconnectedAt: number | null; ready: boolean; tieRank: number; funds: number;
  allocations: Record<string, number>; allocationReadyAt: number; leaderAction: GovLeaderAction | null;
  leaderActionsUsed: number;
  regularBillsUsed: number; priorityBillsUsed: number; trust: Record<string, number>;
  contribution: number; lastNpcAt: number;
}
export interface GovernanceDistrict {
  id: string; name: string; population: number; metrics: GovMetrics;
  support: Record<string, number>; reach: Record<string, number>;
}
export interface GovernanceBill extends Omit<GovBillView, "votes" | "selfVote"> {
  ballots: Record<string, VoteChoice>;
}
export interface GovernanceState {
  id: string; rulesVersion: string; seed: number; config: GovernanceConfig;
  phase: GovernancePhase; elapsed: number; phaseElapsed: number; term: number; governanceSeconds: number;
  paused: boolean; parties: GovernanceParty[]; districts: GovernanceDistrict[];
  governmentId: string | null; coalition: string[]; bills: GovernanceBill[];
  projects: GovProject[]; loans: GovLoan[]; taxLevel: number; cash: number;
  metrics: GovMetrics; offers: GovOffer[]; events: GovEvent[]; winners: string[];
  eventDamage: Partial<GovMetrics>; warnedTerms: number[]; eventTerms: number[];
  sequence: number; agendaCursor: number; lastAgendaParty: string | null;
  elections: { term: number; votes: Record<string, number>; seats: Record<string, number> }[];
  outlook: { at: number; support: Record<string, Record<string, number>> };
}
