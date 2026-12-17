import { challengeFighters, type Challenge, type DojoData } from "./data";
import { betDamp } from "./engine/betting";
import { expectedScore } from "./engine/elo";
import { forecast, type Forecast } from "./engine/forecast";
import { resolveRules } from "./engine/modifiers";
import { teamForecast } from "./engine/teamForecast";

/** Plain pre-bout estimate for a challenge: one bout, or a whole team match. */
export function challengeForecast(d: DojoData, c: Challenge, rating: (id: string) => number): Forecast {
  const pair = (r: string, w: string) => forecast({ eloExpected: expectedScore(rating(r), rating(w), d.rules.elo.scale), rules: resolveRules([]), secondsLeft: d.rules.elo.regulationSec });
  return c.team ? teamForecast(c.team, pair) : pair(c.challenger, c.opponent);
}

/** New-player damper for a bout's odds (Sò 2026-12-17): < newcomer.minBouts ranked bouts on either side. */
export function challengeBetDamp(d: DojoData, c: Challenge, table: Map<string, { rankedMatches: number }>): number {
  return betDamp(challengeFighters(c), (id) => table.get(id)?.rankedMatches ?? 0, d.rules.betting);
}
