export interface Receipt {
  commandId: string;
  status: "accepted" | "applied" | "rejected" | "unknown";
  code?: string;
  appliedAt?: number;
}
export interface SessionInfo {
  id: string;
}
