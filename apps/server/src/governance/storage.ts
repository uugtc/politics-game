import type { GovernanceState } from "@politics/game-core/governance";
import type { GovernanceCommandReceipt } from "@politics/protocol";

// Session ownership, invitation secrets, and receipts are stored only on the server.
export interface GovernanceSnapshot {
  id: string;
  name: string;
  visibility: "public" | "private";
  inviteCode: string;
  createdAt: number;
  updatedAt: number;
  revision: number;
  humanSeats: number;
  started: boolean;
  cancelled?: boolean;
  hostId: string;
  seats: { sessionId: string; partyId: string }[];
  epochs: Record<string, number>;
  receipts: Record<string, GovernanceCommandReceipt>;
  state: GovernanceState;
}
