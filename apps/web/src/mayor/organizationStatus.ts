import { mayorOrganizationEligible } from "@politics/content";
import type { MayorPlayerView } from "@politics/protocol";

export function organizationStatus(
  view: MayorPlayerView,
  org: MayorPlayerView["catalog"]["organizations"][number],
  elapsed: number,
) {
  const { self, catalog } = view;
  const contract = self.contracts.find((c) => c.organizationId === org.id);
  const blocked = self.blockedOrganizations.includes(org.id);
  const eligible = !blocked && mayorOrganizationEligible(org, self.pledges);
  const restriction = elapsed > catalog.illegalCutoff ? "受付終了"
    : blocked ? "取引停止" : !eligible ? "公約条件未達" : "";
  const wait = Math.max(0, catalog.fundingOpen - elapsed);
  const status = contract ? contract.stopped ? "契約停止" : "契約中"
    : restriction || (wait ? "開始前" : "契約可");
  return { contract, eligible, restriction, wait, status };
}
