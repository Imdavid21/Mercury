import { fmtUsd } from "./format";
import { TIERS } from "./allocate";
import { controlOf } from "./rater/score";
import { GRADES, type Grade, type MarketRating } from "./rater/types";

export interface Fact {
  good: boolean;
  text: string;
}

/** What Mercury found, in words anyone uses. Only facts behind the grade, the worst first, and at most three. */
export function plainFacts(m: MarketRating): Fact[] {
  const i = m.inputs;
  const has = (re: RegExp) => m.caps.find((c) => re.test(c.reason));
  const control = controlOf(i);
  const bad: string[] = [];
  const good: string[] = [];

  if (has(/setup|frozen/i)) bad.push("It is not open yet.");
  if (has(/^Exploited/i)) bad.push("It was hacked in the last 12 months.");
  if (control.kind === "single") bad.push("One key can change all the rules.");
  if (has(/No backstop/i)) bad.push("No safety money if loans go bad.");
  const thin = /covers ([\d.]+)%/.exec(has(/^Backstop covers/i)?.reason ?? "")?.[1];
  if (thin) bad.push(`Safety money covers only ${thin}% of the loans.`);
  if (has(/on ice/i)) bad.push("New loans are stopped.");
  if (has(/Protocol incident/i)) bad.push("The team behind it had a security problem this year.");
  if (has(/No audit/i)) bad.push("Nobody has checked its own code.");
  if (has(/of USDC supplied/i)) bad.push("Very little money is in it.");
  if (has(/not yet read/i)) bad.push("Some of its facts cannot be checked yet.");
  if (i.market.utilization >= 0.85) bad.push(`${Math.round(i.market.utilization * 100)}% is lent out, so getting money back can take time.`);

  if (control.kind === "multisig" && control.threshold && control.signers) good.push(`${control.threshold} of ${control.signers} keys must agree before rules change.`);
  if (control.kind === "locked") good.push("Nobody can change the rules.");
  if (control.kind === "dao") good.push("Rule changes need a vote and a wait.");
  if (i.market.suppliedUsd >= 5_000_000) good.push(`${fmtUsd(i.market.suppliedUsd)} is already in it.`);

  const passes = passesVaults(m.grade);
  const pick = passes ? [...good.slice(0, 2).map((text) => ({ good: true, text })), ...bad.slice(0, 1).map((text) => ({ good: false, text }))] : bad.slice(0, 3).map((text) => ({ good: false, text }));
  return pick.length ? pick : [{ good: passes, text: `It scores ${m.score} out of 100.` }];
}

const LOWEST = Math.min(...TIERS.map((t) => GRADES.indexOf(t.floor)));
/** Whether at least one Mercury vault is allowed to lend to this grade. */
export const passesVaults = (g: Grade) => GRADES.indexOf(g) >= LOWEST;

/** Markets worth guessing at: real money in them, best yield first, and one that looks good but is not to open with. */
export function guessable(markets: MarketRating[], count = 5): MarketRating[] {
  const pool = markets
    .filter((m) => m.inputs.market.suppliedUsd >= 10_000)
    .sort((a, b) => b.inputs.market.supplyApy - a.inputs.market.supplyApy || b.inputs.market.suppliedUsd - a.inputs.market.suppliedUsd)
    .slice(0, count);
  const trap = pool.find((m) => !passesVaults(m.grade));
  return trap ? [trap, ...pool.filter((m) => m !== trap)] : pool;
}
