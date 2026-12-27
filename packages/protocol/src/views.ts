export interface NewsEffectsView {
  boosts: Record<Issue, number>;
  active: {
    id: string;
    label: string;
    description: string;
    issue: Issue;
    tier: "small" | "medium" | "major";
    stage: "rising" | "fading" | "steady";
    boost: number;
    at: number;
    endsAt: number | null;
  }[];
}
// This module intentionally contains no game-core or private content imports.
export type Issue = "development" | "transit" | "service";
export type Policies = Record<Issue, string>;
export type SlotId = "candidate" | "staff1" | "staff2" | "advertising";
export type ActionKind =
  | "speech"
  | "fundraise"
  | "outreach"
  | "advertise"
  | "poll"
  | "investigate"
  | "recover";
export interface ActionRequest {
  kind: ActionKind;
  districtId?: string | undefined;
  issue?: Issue | undefined;
  targetId?: string | undefined;
  repeat?: boolean | undefined;
  intensity?: "standard" | "focused" | undefined;
}
export interface SlotView {
  revision: number;
  location: string | null;
  action:
    | (ActionRequest & {
        startedAt: number;
        endsAt: number | null;
        stage: "moving" | "working";
        payout?: number;
      })
    | null;
  queued: ActionRequest | null;
}
export interface PublicCatalog {
  cityName: string;
  scenarioId: string;
  scenarioLabel: string;
  scenarioDescription: string;
  districts: {
    id: string;
    label: string;
    description: string;
    populationShare: number;
    groups: { label: string }[];
  }[];
  policies: {
    id: string;
    issue: Issue;
    label: string;
    description: string;
    cost: number;
  }[];
  organizations: { id: string; label: string; policyId: string }[];
  budget: number;
  defaultPolicies: Policies;
  timings: {
    preparation: number;
    campaign: number;
    movement: number;
    speech: number;
    fundraise: number;
    poll: number;
    investigate: number;
    recover: number;
    policyChange: number;
    adPrepare: number;
    focusedAd: number;
  };
  costs: {
    speech: number;
    poll: number;
    investigate: number;
    recover: number;
    staffPerMinute: number;
    adPerMinute: number;
    adContact: number;
    focusedAdPerMinute: number;
    focusedAdContact: number;
    fundraiseIncome: number;
    fundraiseStep: number;
    fundraiseFloor: number;
    fundraiseRecoverSeconds: number;
    incomePerMinute: number;
  };
  funding: {
    open: number;
    close: number;
    amount: number;
    interval: number;
    payments: number;
  };
}
export interface PollView {
  districtId: string;
  at: number;
  ranges: Record<string, [number, number]>;
  abstention: [number, number];
  concerns: Issue[];
  research?: {
    issueWeights: Record<Issue, number>;
    policies: { policyId: string; approval: [number, number, number, number, number] }[];
  };
}
export interface EvidenceView {
  id: string;
  targetId: string;
  through: number;
  foundAt: number;
  published: boolean;
  receiptIds: string[];
}
export interface ContractView {
  organizationId: string;
  acceptedAt: number;
  payments: number;
  stopped: boolean;
  exposed: boolean;
}
export interface EventDetails {
  policies?: Policies;
  action?: ActionRequest;
  slotId?: SlotId;
  payout?: number;
}
export interface TimelineEntry {
  at: number;
  kind: string;
  message: string;
  candidateId?: string;
  details?: EventDetails;
}
export interface ElectionResult {
  reason: "vote" | "surrender" | "disconnect" | "invalid";
  winners: string[];
  votes: Record<string, number>;
  districts: Record<string, Record<string, number>>;
  abstention: number;
  message: string;
}
export interface PlayerView {
  mayor?: import("./mayor.js").MayorPlayerView;
  protocolVersion: 1;
  matchId: string;
  candidateId: string;
  phase: "waiting" | "preparation" | "campaign" | "finished";
  elapsed: number;
  preparationRemaining: number;
  remaining: number;
  recruitRemaining?: number;
  connectionEpoch: number;
  catalog: PublicCatalog;
  candidates: {
    id: string;
    name: string;
    ready: boolean;
    connected: boolean;
    bot: boolean;
    policies: Policies | null;
    credibility: "安定" | "揺らぎ" | "深刻";
    speech: { districtId: string; issue: Issue } | null;
    advertising: {
      districtId: string;
      issue: Issue;
      intensity: "standard" | "focused";
    } | null;
  }[];
  outlook: {
    at: number;
    districts: {
      id: string;
      status: "自分優勢" | "接戦" | "相手優勢";
      abstention: "少ない" | "中程度" | "多い";
      explanations: string[];
      support?: Record<string, number>;
      abstentionShare?: number;
    }[];
  };
  self: {
    funds: number;
    credibility: number;
    understandingEffect: number;
    policies: Policies;
    focus: Issue;
    slots: Record<SlotId, SlotView>;
    policyChange: { policies: Policies; endsAt: number } | null;
    polls: PollView[];
    evidence: EvidenceView[];
    investigations: {
      targetId: string;
      through: number;
      at: number;
      found: boolean;
    }[];
    contract: ContractView | null;
    receipts: { id: string; at: number; amount: number }[];
    notifications: TimelineEntry[];
    fundraising: {
      nextIncome: number;
      chainIncome: number | null;
      lockedIncome: number | null;
      fatigue: number;
      recoverSecondsRemaining: number;
      fullIncome: number;
      floorIncome: number;
      step: number;
      recoverSeconds: number;
    };
  };
  timeline: TimelineEntry[];
  news: NewsEffectsView;
  result: ElectionResult | null;
  review:
    | {
        candidateId: string;
        events: TimelineEntry[];
        resources: {
          finalFunds: number;
          finalCredibility: number;
          totalFunding: number;
          totalFundraising: number;
          totalSpent: number;
        };
        contract: ContractView | null;
        receipts: { id: string; at: number; amount: number }[];
        evidence: EvidenceView[];
      }[]
    | null;
  persistence: "volatile" | "pending" | "saved";
}
export interface RoomSummary {
  id: string;
  name: string;
  scenarioId: string;
  scenarioLabel: string;
  players: number;
}
export interface LobbyData {
  rooms: RoomSummary[];
  scenarios: { id: string; label: string; description: string }[];
  accepting: boolean;
  resumeMatchId: string | null;
}
