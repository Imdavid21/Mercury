import fs from "node:fs";
import { expect, it } from "vitest";
import { guessable, passesVaults, plainFacts } from "./plain";
import { rate } from "./rater/score";
import type { MarketRating } from "./rater/types";

const file = ["lib/snapshot.mainnet.json", "lib/rater/snapshot.mainnet.json"].find((f) => fs.existsSync(f))!;
const markets = (JSON.parse(fs.readFileSync(file, "utf8")).markets as { inputs: MarketRating["inputs"] }[]).map((m) => ({ ...rate(m.inputs), id: m.inputs.pool, inputs: m.inputs }) as MarketRating);

it("says something about every market, and never praises one its vaults refuse", () => {
  for (const m of markets) {
    const facts = plainFacts(m);
    expect(facts.length).toBeGreaterThan(0);
    expect(facts.length).toBeLessThanOrEqual(3);
    if (!passesVaults(m.grade)) expect(facts.every((f) => !f.good)).toBe(true);
  }
});
it("opens with a market that looks better than it is", () => {
  const deck = guessable(markets);
  expect(new Set(deck.map((m) => m.id)).size).toBe(deck.length);
  if (deck.some((m) => !passesVaults(m.grade))) expect(passesVaults(deck[0].grade)).toBe(false);
});
