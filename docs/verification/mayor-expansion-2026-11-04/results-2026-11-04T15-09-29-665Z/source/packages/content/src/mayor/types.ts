export const mayorIssues = ["development", "employment", "transit", "housing", "education", "health", "environment", "safety", "tax"] as const;
export type MayorIssue = typeof mayorIssues[number];
export const mayorIssueLabels: Record<MayorIssue, string> = { development: "開発", employment: "雇用・産業", transit: "交通", housing: "住宅", education: "子育て・教育", health: "医療・介護", environment: "防災・環境", safety: "治安", tax: "税・財政" };
export interface MayorPolicy { id: string; issue: MayorIssue; label: string; description: string; cost: number; conflicts: string[]; }
export interface MayorResident {
  id: string; districtId: string; label: string; population: number;
  age: "young" | "middle" | "senior";
  employment: "employee" | "self-employed" | "part-time" | "unemployed" | "student" | "retired";
  industry: string; income: "low" | "middle" | "high"; assets: "low" | "middle" | "high"; debt: boolean;
  housing: "rent" | "own"; children: boolean; care: boolean; car: boolean; opinion: "growth" | "security";
  affiliations: string[]; weights: Record<MayorIssue, number>; baseline: Record<MayorIssue, number>;
  ratings: Record<string, number>; credibilitySensitivity: number; donationCapacity: number; donationWillingness: number; integrity: number;
}
export interface MayorOrganization {
  id: string; label: string; description: string; requiredAny: string[]; forbidden: string[];
  amount: number; payments: number; interval: number; penalty: number;
  districts: string[]; bribeReach: number; publicSupport: boolean;
}
export interface MayorConfig {
  policies: MayorPolicy[]; residents: MayorResident[]; organizations: MayorOrganization[];
  budget: number; defaultPledges: string[]; workforce: number; initialFunds: number;
  additionalLimit: number; hireSize: number; hireCost: number; hirePreparation: number; hireDuration: number;
  movement: number; adPreparation: number; changeSeconds: number;
  campaignSeconds: number; preparationSeconds: number; illegalCutoff: number;
  staffCost: number; adCost: number; pollCost: number; investigationCost: number; bribeCost: number;
  fundingOpen: number; supportSeconds: number; awarenessRate: number; understandingRate: number;
  donationContact: number; recoverySeconds: number; recoveryGain: number;
}
