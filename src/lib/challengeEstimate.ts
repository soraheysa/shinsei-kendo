import type { Challenge, DojoData } from "./data";
import { expectedScore } from "./engine/elo";
import { forecast, type Forecast } from "./engine/forecast";
import { resolveRules } from "./engine/modifiers";
import { teamForecast } from "./engine/teamForecast";

/** Plain pre-bout estimate for a challenge: one bout, or a whole team match. */
export function challengeForecast(d: DojoData, c: Challenge, rating: (id: string) => number): Forecast {
  const pair = (r: string, w: string) => forecast({ eloExpected: expectedScore(rating(r), rating(w), d.rules.elo.scale), rules: resolveRules([]), secondsLeft: d.rules.elo.regulationSec });
  return c.team ? teamForecast(c.team, pair) : pair(c.challenger, c.opponent);
}
