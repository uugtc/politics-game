export type Issue = "development" | "transit" | "service";

export interface Policy {
  id: string;
  issue: Issue;
  label: string;
  description: string;
  cost: number;
}

export type Policies = Record<Issue, string>;

export interface VoterType {
  id: string;
  share: number;
  weights: Record<Issue, number>;
  ratings: Record<string, number>;
}

export interface Group {
  id: string;
  label: string;
  share: number;
  types: VoterType[];
}

export interface District {
  id: string;
  label: string;
  description: string;
  populationShare: number;
  groups: Group[];
}

export interface Organization {
  id: string;
  label: string;
  policyId: string;
}

export interface News {
  id: string;
  at: number;
  issue: Issue;
  label: string;
  description: string;
  weightBoost: number;
  duration: number;
}

export interface TransientNews {
  id: string;
  at: number;
  tier: "small" | "medium";
  issue: Issue;
  label: string;
  description: string;
  weightBoost: number;
  riseSeconds: number;
  decaySeconds: number;
}

export interface Balance {
  preparationSeconds: number;
  campaignSeconds: number;
  disconnectSeconds: number;
  movementSeconds: number;
  speechSeconds: number;
  fundraiseSeconds: number;
  pollSeconds: number;
  investigateSeconds: number;
  recoverSeconds: number;
  adPrepareSeconds: number;
  policyChangeSeconds: number;
  initialFunds: number;
  initialCredibility: number;
  baseIncomePerMinute: number;
  speechCost: number;
  fundraiseIncome: number;
  fundraiseFatigueStep: number;
  fundraiseFatigueMax: number;
  fundraiseRecoverSeconds: number;
  staffPerMinute: number;
  adPerMinute: number;
  focusedAdPerMinute: number;
  focusedAdSeconds: number;
  pollCost: number;
  investigateCost: number;
  recoverCost: number;
  recoverGain: number;
  policyPenalty: number;
  exposurePenalty: number;
  fundingOpen: number;
  fundingClose: number;
  fundingAmount: number;
  fundingInterval: number;
  fundingPayments: number;
  outlookInterval: number;
  initialAwareness: number;
  initialUnderstanding: number;
  temperature: number;
  supportTimeConstant: number;
  awarenessRate: number;
  understandingRate: number;
  lowCredibilityUnderstandingFloor: number;
  speechContact: number;
  staffContact: number;
  adContact: number;
  focusedAdContact: number;
  policyBaseline: number;
  policyUnderstanding: number;
  awarenessWeight: number;
  credibilityWeight: number;
}

export interface GameConfig {
  mayor?: import("./mayor/types.js").MayorConfig;
  rulesVersion: string;
  scenarioId: string;
  cityName: string;
  electorate: number;
  districts: District[];
  policies: Policy[];
  defaultPolicies: Policies;
  budget: number;
  organizations: Organization[];
  news: News[];
  transientNews?: TransientNews[];
  newsBoostCap?: number;
  balance: Balance;
}
