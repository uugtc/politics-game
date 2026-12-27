export type StockTone = "ok" | "warn" | "low";

export function fundsTone(funds: number): StockTone {
  if (funds < 10) return "low";
  if (funds < 20) return "warn";
  return "ok";
}

export function credibilityTone(credibility: number): StockTone {
  if (credibility < 25) return "low";
  if (credibility < 50) return "warn";
  return "ok";
}

export function timerTone(remaining: number): StockTone {
  if (remaining <= 60) return "low";
  if (remaining <= 180) return "warn";
  return "ok";
}
