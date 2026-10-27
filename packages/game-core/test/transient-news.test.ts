import { expect, it } from "vitest";
import { effectiveWeights } from "../src/support.js";
import { newsEffects } from "../src/news.js";
import { config } from "@politics/content";
import { createMatch } from "../src/create-match.js";
import { campaign, advance } from "./helpers.js";

it("small news rises, fades and expires without changing underlying policy opinions", () => {
  const base = structuredClone(campaign());
  base.config.news = [];
  base.config.transientNews = [{ id: "test", at: 10, tier: "small", issue: "transit", label: "隣町", description: "交通への関心", weightBoost: .04, riseSeconds: 10, decaySeconds: 40 }];
  const voter = base.voters[0]!;
  const before = structuredClone(voter);
  expect(newsEffects(base).active).toHaveLength(0);
  for (const [at, boost, stage] of [[10,0,"rising"],[20,.04,"fading"],[40,.02,"fading"]] as const) {
    const s = advance(base, at);
    expect(newsEffects(s).boosts.transit).toBeCloseTo(boost);
    expect(newsEffects(s).active[0]?.stage).toBe(stage);
    expect(effectiveWeights(s, s.voters[0]!).transit).toBeCloseTo((before.weights.transit + boost)/(1+boost));
    expect(s.voters[0]!.ratings).toEqual(before.ratings);
    expect(s.voters[0]!.weights).toEqual(before.weights);
  }
  expect(newsEffects(advance(base,60)).active).toHaveLength(0);
  expect(effectiveWeights(advance(base,60),voter)).toEqual(effectiveWeights(base,voter));
});
it("caps overlapping small, medium and major news on the same issue", () => {
  const s = structuredClone(campaign());
  s.elapsed = 600; s.newsId = s.config.news[0]!.id; s.newsProgress = 1;
  s.config.transientNews = ["a","b"].map(id => ({id,at:570,tier:"medium",issue:"development",label:id,description:id,weightBoost:.08,riseSeconds:30,decaySeconds:180}));
  expect(newsEffects(s).boosts.development).toBeCloseTo(.2);
  const w = effectiveWeights(s,s.voters[0]!);
  expect(Object.values(w).reduce((a,b)=>a+b,0)).toBeCloseTo(1);
});
it("announces each temporary news once, with medium events rarer than small", () => {
  const s = advance(campaign(),1079);
  const small = s.events.filter(e=>e.kind==='news-small');
  const medium = s.events.filter(e=>e.kind==='news-medium');
  expect(small).toHaveLength(11); expect(medium).toHaveLength(3);
  expect(new Set([...small,...medium].map(e=>`${e.kind}:${e.at}`)).size).toBe(14);
  expect(s.events.filter(e=>e.kind==='news')).toHaveLength(1);
  expect(advance(campaign(),1079)).toEqual(s);
});
it("legacy configs without temporary news retain their original important-news weight", () => {
  const s=structuredClone(campaign()); delete s.config.transientNews; delete s.config.newsBoostCap; s.config.rulesVersion="1.2.0";
  s.config.news[0]!.weightBoost=.35;
  s.newsId=s.config.news[0]!.id; s.newsProgress=1;
  expect(newsEffects(s).boosts.development).toBeCloseTo(.35);
  expect(advance(s,300).events.some(e=>e.kind==='news-small'||e.kind==='news-medium')).toBe(false);
});

it("keeps preparation and the voting boundary free of new temporary headlines", () => {
  const prep = advance(createMatch(config, ["a","b"], 7), 100);
  expect(prep.phase).toBe("preparation");
  expect(newsEffects(prep).active).toHaveLength(0);
  expect(prep.events.some(e=>e.kind==='news-small'||e.kind==='news-medium')).toBe(false);
  const s = structuredClone(campaign());
  s.config.transientNews = [{ id:'too-late', at:1080, tier:'medium',issue:'service',label:'late',description:'late',weightBoost:.08,riseSeconds:30,decaySeconds:180 }];
  expect(advance(s,1080).events.some(e=>e.kind==='news-medium')).toBe(false);
});
