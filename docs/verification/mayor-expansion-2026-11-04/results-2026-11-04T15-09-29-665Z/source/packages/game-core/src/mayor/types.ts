import type { MayorIssue } from "@politics/content";
import type { MayorCandidateState } from "@politics/protocol";
export interface MayorVoter {
  id: string; population: number; districtId: string; support: Record<string, number>; abstention: number;
  awareness: Record<string, number>; understanding: Record<string, Record<MayorIssue, number>>; donationRemaining: number;
}
export interface MayorCase { id: string; ownerId: string; kind: "funding" | "bribe" | "hire"; organizationId: string | null; districtId: string | null; at: number; exposed: boolean; principal: number; penalty: number; active: boolean; }
export interface MayorState { candidates: MayorCandidateState[]; voters: MayorVoter[]; cases: MayorCase[];
  policyScores: Record<string, Record<string, Record<MayorIssue, number>>>;
  outlook: { at: number; districts: { id: string; support: Record<string, number>; abstention: number }[] };
}
