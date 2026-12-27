import type { GameCommand, PlayerView } from "@politics/protocol";

export function mayorBotCommands(view: PlayerView): GameCommand[] {
  const mayor = view.mayor;
  if (!mayor) return [];
  if (view.phase === "preparation") {
    if (view.candidates.find((c) => c.id === view.candidateId)?.ready) return [];
    return [
      { type: "mayorPledges", pledges: [...mayor.catalog.defaultPledges] },
      { type: "ready" },
    ];
  }
  if (view.phase !== "campaign") return [];
  const districtIds = view.catalog.districts.map((d) => d.id);
  const pledge = mayor.self.pledges[0];
  const issue =
    mayor.catalog.policies.find((p) => p.id === pledge)?.issue ?? "employment";
  const commands: GameCommand[] = [];
  if (view.elapsed === 0) {
    districtIds.slice(0, 3).forEach((districtId, i) => {
      commands.push({
        type: "mayorOrder",
        id: `region-${i}`,
        kind: "outreach",
        people: 30,
        districtId,
        issue,
      });
    });
    commands.push({
      type: "mayorOrder",
      id: "fund",
      kind: "fundraise",
      people: 10,
      districtId: districtIds[3]!,
    });
  }
  if (view.elapsed % 180 === 0) {
    commands.push({
      type: "mayorCandidate",
      kind: "speech",
      districtId: districtIds[Math.floor(view.elapsed / 180) % 4]!,
      issue,
      repeat: true,
    });
  }
  return commands;
}
