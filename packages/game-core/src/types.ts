import type { GameConfig, Issue, Policies } from "@politics/content";
import type {
  ActionRequest,
  SlotId,
  SlotView,
  ElectionResult,
  PollView,
  EvidenceView,
  ContractView,
  TimelineEntry,
  EventDetails,
} from "@politics/protocol";
import type { GameCommand, Receipt } from "@politics/protocol";
export type { Issue, Policies, ActionRequest, SlotId, ElectionResult };
export interface Action extends ActionRequest {
  startedAt: number;
  endsAt: number | null;
  stage: "moving" | "working";
  payout?: number;
  receiptIds?: string[];
  through?: number;
  cancelOnArrival?: boolean;
}
export interface Slot extends Omit<SlotView, "action"> {
  action: Action | null;
  travelDestination?: string;
}
export interface Candidate {
  id: string;
  name: string;
  policies: Policies;
  focus: Issue;
  ready: boolean;
  funds: number;
  credibility: number;
  fundraiseFatigue: number;
  fundraiseRecoverProgress: number;
  slots: Record<SlotId, Slot>;
  policyChange: { policies: Policies; endsAt: number } | null;
  contract: ContractView | null;
  receipts: { id: string; at: number; amount: number }[];
  evidence: EvidenceView[];
  polls: PollView[];
  investigations: {
    targetId: string;
    through: number;
    at: number;
    found: boolean;
  }[];
  disconnectedAt: number | null;
  notifications: TimelineEntry[];
}
export interface VoterState {
  typeId: string;
  districtId: string;
  population: number;
  weights: Record<Issue, number>;
  ratings: Record<string, number>;
  awareness: Record<string, number>;
  understanding: Record<string, Record<Issue, number>>;
  support: Record<string, number>;
  abstention: number;
}
export interface InternalEvent extends TimelineEntry {
  visibility: "public" | "private";
  details?: EventDetails & Record<string, unknown>;
}
export interface MatchState {
  mayor?: import("./mayor/types.js").MayorState;
  config: GameConfig;
  seed: number;
  phase: "preparation" | "campaign" | "finished";
  elapsed: number;
  preparationElapsed: number;
  candidates: Candidate[];
  voters: VoterState[];
  events: InternalEvent[];
  result: ElectionResult | null;
  outlook: {
    explanations?: Record<string, Record<string, string[]>>;
    at: number;
    districts: Record<
      string,
      { support: Record<string, number>; abstention: number }
    >;
  };
  newsId: string | null;
  newsProgress: number;
  sequence: number;
}
export interface AppliedInput {
  candidateId: string;
  commandId: string;
  applyAt: number;
  appliedTick?: number;
  expectedSlotRevision?: number;
  command: GameCommand | { type: "connection"; connected: boolean };
}
export interface StepResult {
  state: MatchState;
  results: Receipt[];
  events: InternalEvent[];
}
