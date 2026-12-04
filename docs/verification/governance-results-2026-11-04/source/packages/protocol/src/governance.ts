import { z } from "zod";
import type { GovernanceConfig, GovIdeology, GovMetric, GovMetrics, GovPolicy } from "@politics/content";
export type { GovernanceConfig, GovIdeology, GovMetric, GovMetrics, GovPolicy };
export type GovernancePhase = "preparation" | "campaign" | "formation" | "governing" | "finished";
export type VoteChoice = "yes" | "no" | "abstain";
export type PolicyProposal =
  | { kind: "policy"; policyId: string; districtId: string; scale: 1 | 2; funding: "cash" | "debt" }
  | { kind: "tax"; level: number }
  | { kind: "repeal"; projectId: string };
export interface GovPledge { policyId: string; districtId: string; scale: 1 | 2 }
export interface GovLoan { id: string; principal: number; remaining: number; rate: number; yearsLeft: number; annualPrincipal: number }
export interface GovProject {
  id: string; policyId: string; districtId: string; scale: 1 | 2; cost: number; upkeep: number;
  startsAt: number; completesAt: number; completed: boolean; proposerId: string; billId?: string;
}
export interface GovFinanceRow { year: number; revenue: number; expenses: number; repayment: number; cash: number; coverage: number }
export interface FinanceForecast {
  rows: GovFinanceRow[]; minCash: number; affordable: boolean; coverage: number;
  debt: number; annualRepayment: number; annualUpkeep: number; annualBalance: number; structuralBalance: number;
  sustainableMetrics: GovMetrics; assumptions: string[];
}
export interface GovScore { raw: number; sustainable: number; score: number; metrics: GovMetrics }
export interface GovPartyView {
  id: string; name: string; color: string; ideology: GovIdeology; seats: number; support: number;
  credibility: number; pledges: GovPledge[]; scores: number[]; scoreHistory: GovScore[]; totalScore: number;
  supportFor: string | null; joinCoalition: boolean; isNpc: boolean; connected: boolean; ready: boolean;
  tieRank: number; scorePreview: GovScore;
}
export interface GovBillView {
  id: string; title: string; proposerId: string; proposal: PolicyProposal; revision: number;
  status: "queued" | "debating" | "passed" | "rejected" | "withdrawn";
  startsAt: number | null; deadline: number | null; freezeAt: number | null; priority: boolean;
  votes: Record<string, VoteChoice> | null; selfVote: VoteChoice | null;
  seatWeights: Record<string, number> | null;
  announcements: Record<string, VoteChoice>; term: number; resultMessage: string;
  revisions: { revision: number; proposal: PolicyProposal; at: number }[];
}
export interface GovOffer {
  id: string; from: string; to: string[]; billId: string | null; requestedVote: VoteChoice;
  conditionBillId: string | null; conditionVote: VoteChoice; text: string;
  createdAt: number; acceptedBy: string[]; published: boolean;
}
export interface GovLeaderAction { districtId: string; kind: "speech" | "explain" | "record"; endsAt: number }
export interface GovEvent { at: number; text: string; kind: "info" | "election" | "bill" | "finance" | "warning" | "score" }
export interface GovernanceView {
  mode: "governance"; matchId: string; phase: GovernancePhase | "waiting"; term: number;
  elapsed: number; phaseElapsed: number; phaseDuration: number; year: number; paused: boolean;
  canPause: boolean; partyId: string; connectionEpoch: number; config: GovernanceConfig; governmentId: string | null; coalition: string[];
  parties: GovPartyView[];
  districts: { id: string; name: string; population: number; metrics: GovMetrics; support: Record<string, number> }[];
  city: { cash: number; revenue: number; baseExpense: number; taxLevel: number; metrics: GovMetrics; forecast: FinanceForecast; loans: GovLoan[] };
  self: { funds: number; allocations: Record<string, number>; leaderAction: GovLeaderAction | null; leaderActionsUsed: number; regularBillsUsed: number; priorityBillsUsed: number; trust: Record<string, number> };
  policies: GovPolicy[]; metricLabels: Record<GovMetric, string>; baselineMetrics: GovMetrics; projects: GovProject[];
  bills: GovBillView[]; offers: GovOffer[]; events: GovEvent[]; winners: string[];
  hostId?: string; humanSeats?: number; joinedHumans?: number; inviteCode?: string;
  cancelled?: boolean;
}
export interface GovernanceReceipt { ok: boolean; code: string; message?: string }
const id = z.string().min(1).max(100);
const vote = z.enum(["yes", "no", "abstain"]);
export const governanceProposalSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("policy"), policyId: id, districtId: id, scale: z.union([z.literal(1), z.literal(2)]), funding: z.enum(["cash", "debt"]) }).strict(),
  z.object({ kind: z.literal("tax"), level: z.number().int().min(-2).max(2) }).strict(),
  z.object({ kind: z.literal("repeal"), projectId: id }).strict(),
]);
export const governanceCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ready") }).strict(),
  z.object({ type: z.literal("platform"), pledges: z.array(z.object({ policyId: id, districtId: id, scale: z.union([z.literal(1), z.literal(2)]) }).strict()).max(2) }).strict(),
  z.object({ type: z.literal("allocate"), allocations: z.record(id, z.number().int().min(0).max(4)) }).strict(),
  z.object({ type: z.literal("leader"), districtId: id, kind: z.enum(["speech", "explain", "record"]) }).strict(),
  z.object({ type: z.literal("supportGovernment"), partyId: id.nullable(), join: z.boolean() }).strict(),
  z.object({ type: z.literal("propose"), proposal: governanceProposalSchema, priority: z.boolean().optional() }).strict(),
  z.object({ type: z.literal("amend"), billId: id, revision: z.number().int().positive(), proposal: governanceProposalSchema }).strict(),
  z.object({ type: z.literal("vote"), billId: id, revision: z.number().int().positive(), choice: vote }).strict(),
  z.object({ type: z.literal("announceVote"), billId: id, choice: vote }).strict(),
  z.object({ type: z.literal("offer"), to: z.array(id).min(1).max(3), billId: id.nullable(), requestedVote: vote, conditionBillId: id.nullable(), conditionVote: vote, text: z.string().max(160) }).strict(),
  z.object({ type: z.literal("respondOffer"), offerId: id, accept: z.boolean() }).strict(),
  z.object({ type: z.literal("publishOffer"), offerId: id }).strict(),
  z.object({ type: z.literal("pause"), paused: z.boolean() }).strict(),
]);
export type GovernanceCommand = z.infer<typeof governanceCommandSchema>;
export interface GovernanceEnvelope { commandId: string; connectionEpoch: number; command: GovernanceCommand }
export interface GovernanceCommandReceipt extends GovernanceReceipt { commandId: string; status: "applied" | "rejected" | "unknown" }
export const governanceEnvelopeSchema = z.object({ commandId: z.string().uuid(), connectionEpoch: z.number().int().nonnegative(), command: governanceCommandSchema }).strict();
export interface GovernanceRoomEntry { matchId: string; inviteCode?: string }
export interface GovernanceLobby {
  rooms: { id: string; name: string; joinedHumans: number; humanSeats: number }[];
  resumeMatchId: string | null; accepting: boolean;
}
