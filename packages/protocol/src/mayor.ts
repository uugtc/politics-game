import { isMayorName } from "./mayor-name.js";
import { z } from "zod";
import type { MayorConfig, MayorIssue } from "@politics/content";
const key = z.string().min(1).max(100).regex(/^[a-zA-Z0-9._-]+$/).refine(v => !["__proto__", "constructor", "prototype"].includes(v));
const issue = z.enum(["development", "employment", "transit", "housing", "education", "health", "environment", "safety", "tax"]);
const mayorName = z.string().trim().refine(isMayorName);
export const mayorCommandSchemas = [
  z.object({ type: z.literal("mayorPledges"), pledges: z.array(key).max(27), name: mayorName.optional() }).strict(),
  z.object({ type: z.literal("mayorOrder"), id: key, kind: z.enum(["outreach", "fundraise", "poll", "financeInvestigate", "fieldInvestigate", "advertise", "bribe"]), people: z.number().int().min(1).max(140), districtId: key.optional(), issue: issue.optional(), organizationId: key.optional() }).strict(),
  z.object({ type: z.literal("mayorStop"), id: key }).strict(),
  z.object({ type: z.literal("mayorCandidate"), kind: z.enum(["speech", "fundraise", "recover", "stop"]), districtId: key.optional(), issue: issue.optional(), repeat: z.boolean().optional() }).strict(),
  z.object({ type: z.literal("mayorDeal"), organizationId: key }).strict(),
  z.object({ type: z.literal("mayorEndDeal"), organizationId: key }).strict(),
  z.object({ type: z.literal("mayorHire"), districtId: key }).strict(),
  z.object({ type: z.literal("mayorPublish"), evidenceId: key }).strict(),
  z.object({ type: z.literal("mayorDismiss"), id: key }).strict(),
] as const;
export type MayorCommand = z.infer<typeof mayorCommandSchemas[number]>;
export type MayorTaskKind = Extract<MayorCommand, { type: "mayorOrder" }>["kind"];
export interface MayorTask {
  id: string; kind: MayorTaskKind; districtId: string | null; issue: MayorIssue; organizationId: string | null;
  normal: number; hires: { id: string; people: number }[]; readyAt: number; startedAt: number; caseId: string | null;
}
export interface MayorHire { id: string; people: number; startsAt: number; endsAt: number; districtId: string; caseId: string; }
export interface MayorContract { organizationId: string; acceptedAt: number; payments: number; stopped: boolean; reason: string | null; caseId: string; }
export interface MayorEvidence { id: string; caseId: string; targetId: string; kind: "funding" | "bribe" | "hire"; organizationId: string | null; districtId: string | null; principal: number; from: number; through: number; foundAt: number; published: boolean; }
export interface MayorResearch { key: string; kind: "poll" | "financeInvestigate" | "fieldInvestigate" | "bribe"; districtId: string | null; progress: number; workingSeconds: number; from: number; }
export interface MayorPoll { districtId: string; at: number; weights: Record<MayorIssue, number>; policies: { id: string; approval: number; distribution: number[] }[]; }
export interface MayorNotice { id: string; at: number; text: string; }
export interface MayorCandidateState {
  id: string; pledges: string[]; pendingPledges: { pledges: string[]; endsAt: number } | null;
  funds: number; debt: number; credibility: number; donations: number; spent: number; funding: number;
  tasks: MayorTask[]; hires: MayorHire[]; contracts: MayorContract[]; evidence: MayorEvidence[];
  research: MayorResearch[]; surveyed: { key: string; through: number }[]; polls: MayorPoll[]; notices: MayorNotice[]; blockedOrganizations: string[];
  location: string | null; action: { kind: "speech" | "fundraise" | "recover"; districtId: string | null; issue: MayorIssue; readyAt: number; endsAt: number; repeat: boolean } | null;
}
export interface MayorPlayerView {
  news: { id: string; label: string; issue: MayorIssue; boost: number }[];
  catalog: Omit<MayorConfig, "residents">;
  self: MayorCandidateState;
  candidates: { id: string; name: string; pledges: string[]; credibility: "安定" | "揺らぎ" | "深刻"; speech: { districtId: string; issue: MayorIssue } | null; advertisements: { districtId: string; issue: MayorIssue }[] }[];
  districts: { id: string; label: string; support: Record<string, number>; abstention: number; population: number;
    selfReach: { awareness: number; understanding: Record<MayorIssue, number> };
    composition: { age: Record<string, number>; income: Record<string, number>; employment: Record<string, number>;
      housing: Record<string, number>; children: Record<string, number> }; activity: Record<string, "少ない" | "通常" | "多い"> }[];
  review: { id: string; funds: number; debt: number; credibility: number; donations: number; funding: number; spent: number; contracts: MayorContract[]; cases: { id: string; kind: string; districtId: string | null; organizationId: string | null; at: number; exposed: boolean }[] }[] | null;
}
