import { expect, it } from "vitest";
import { mayorStart } from "../../../packages/game-core/test/mayor-helpers";
import { buildMayorView } from "../../server/src/mayor-view";
import { organizationStatus } from "../src/mayor/organizationStatus";

it("separates contract opening time from access to dispatch settings", () => {
  const view = buildMayorView(mayorStart(["health.clinic"]), "a");
  const { fundingOpen, illegalCutoff, organizations } = view.catalog;
  const care = organizations.find(o => o.id === "care")!;
  const at = (t: number) => organizationStatus(view, care, t);
  expect(at(fundingOpen - 1)).toMatchObject({ status: "開始前", wait: 1, restriction: "" });
  expect(at(fundingOpen).status).toBe("契約可");
  expect(at(illegalCutoff).status).toBe("契約可");
  expect(at(illegalCutoff + 1)).toMatchObject({ eligible: true, restriction: "受付終了" });
  view.self.blockedOrganizations.push(care.id);
  expect(at(fundingOpen)).toMatchObject({ eligible: false, restriction: "取引停止" });
});

it("checks both required alternatives and forbidden policies against current pledges", () => {
  const view = buildMayorView(mayorStart(), "a");
  const org = view.catalog.organizations.find(o => o.id === "property")!;
  const status = () => organizationStatus(view, org, view.catalog.fundingOpen).status;
  expect(status()).toBe("公約条件未達");
  view.self.pledges.push(org.requiredAny[1]!);
  expect(status()).toBe("契約可");
  view.self.pledges.push(org.forbidden[0]!);
  expect(status()).toBe("公約条件未達");
});
