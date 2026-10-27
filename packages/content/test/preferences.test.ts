import { it, expect } from "vitest";
import { config } from "../src/index.js";
it("represents conflicting choices within and across resident groups", () => {
  const groups = config.districts.flatMap((d) => d.groups);
  const renters = groups.find((g) => g.id === "renters")!;
  const builders = groups.find((g) => g.id === "businesses")!;
  expect(renters.types[0]!.ratings["development.preserve"]).toBeGreaterThan(
    renters.types[0]!.ratings["development.large"]!,
  );
  expect(builders.types[0]!.ratings["development.large"]).toBeGreaterThan(
    builders.types[0]!.ratings["development.preserve"]!,
  );
  const families = groups.find((g) => g.id === "commuters")!.types,
    elderly = groups.find((g) => g.id === "elderly")!.types;
  expect(families[0]!.ratings["service.childcare"]).toBeGreaterThan(
    families[0]!.ratings["service.care"]!,
  );
  expect(elderly[0]!.ratings["service.care"]).toBeGreaterThan(
    elderly[0]!.ratings["service.childcare"]!,
  );
  expect(renters.types[1]!.ratings["development.large"]).toBeGreaterThan(
    renters.types[1]!.ratings["development.preserve"]!,
  );
});
