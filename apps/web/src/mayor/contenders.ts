import type { MayorPlayerView } from "@politics/protocol";

// Seats follow the match roster, never the current ranking or the viewer's identity.
const colors = ["#17478f", "#aa3634", "#087361", "#74479b", "#91530a", "#396078"];
export function contenders(
  view: MayorPlayerView,
  seats: readonly { id: string; bot?: boolean }[] = [],
) {
  return view.candidates.map((candidate, index) => {
    const self = view.self.id === candidate.id;
    const seat = index + 1;
    const bot = seats.find((entry) => entry.id === candidate.id)?.bot === true;
    return {
      ...candidate, seat, self, bot,
      color: colors[index % colors.length]!,
      label: self ? "自分" : view.candidates.length === 2 ? "相手" : "候補" + seat,
    };
  });
}
export type Contender = ReturnType<typeof contenders>[number];
export function headerContenders(
  view: MayorPlayerView,
  seats: readonly { id: string; bot?: boolean }[] = [],
) {
  const roster = contenders(view, seats);
  return [...roster.filter((c) => c.self), ...roster.filter((c) => !c.self)];
}
