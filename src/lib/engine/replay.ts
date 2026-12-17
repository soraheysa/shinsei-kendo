/**
 * Replays an ordered match history and produces every player's standing.
 * Nothing derived is stored in the database: change a parameter, replay, and
 * the whole ladder is recomputed. Ideal for audits and for research.
 */
import { countIppons, decideOutcome, markTarget } from "./ippon";
import { eloUpdate, expectedScore, ipponFactor, timeFactor } from "./elo";
import { adjustedExpected } from "./forecast";
import { isPlainRules, resolveRules } from "./modifiers";
import { tierFor } from "./tiers";
import { shiaiStake } from "./stake";
import type { MatchRecord, RuleSet, Tier } from "./types";

export interface PlayerSeed {
  id: string;
  name: string;
  startRating?: number;
  startShc: number;
}

export interface BoutLine {
  matchId: string;
  playedOn: string;
  side: "red" | "white";
  opponent: string;
  result: "W" | "D" | "L";
  ipponsFor: number;
  ipponsAgainst: number;
  ratingBefore: number;
  ratingAfter: number;
  expected: number;
  k: number;
  multiplier: number;
  shcDelta: number;
  tierBefore: string;
  /** Ippon by target in this bout (for per-season technique counts). */
  strikes?: Partial<Record<"men" | "kote" | "do" | "tsuki" | "hansoku", number>>;
  /** The bout ran to the end of the timer (or into encho). Unknown duration counts as not. */
  fullTime?: boolean;
}

export interface Standing {
  id: string;
  name: string;
  rating: number;
  peakRating: number;
  tier: Tier;
  matches: number;
  /** Ranked bouts only (Normal bouts left out); drives the new-player bet damper. */
  rankedMatches: number;
  wins: number;
  draws: number;
  losses: number;
  ipponsFor: number;
  ipponsAgainst: number;
  targets: Record<"men" | "kote" | "do" | "tsuki" | "hansoku", number>;
  shcFromMatches: number;
  history: BoutLine[];
}

/** A manual rating correction, applied at its point in the timeline. */
export interface RatingAdjustment { id: string; member: string; delta: number; playedOn: string; seq: number }

export function replay(players: PlayerSeed[], matches: MatchRecord[], rules: RuleSet, adjustments: RatingAdjustment[] = []): Map<string, Standing> {
  const table = new Map<string, Standing>();
  const ensure = (id: string, name = id): Standing => {
    let s = table.get(id);
    if (!s) {
      const seed = players.find((p) => p.id === id);
      const rating = seed?.startRating ?? rules.elo.defaultRating;
      s = {
        id,
        name: seed?.name ?? name,
        rating,
        peakRating: rating,
        tier: tierFor(rating, rules.tiers),
        matches: 0, rankedMatches: 0, wins: 0, draws: 0, losses: 0,
        ipponsFor: 0, ipponsAgainst: 0,
        targets: { men: 0, kote: 0, do: 0, tsuki: 0, hansoku: 0 },
        shcFromMatches: 0,
        history: [],
      };
      table.set(id, s);
    }
    return s;
  };
  players.forEach((p) => ensure(p.id, p.name));

  const ordered = [...matches].sort((a, b) => a.playedOn.localeCompare(b.playedOn) || a.seq - b.seq);
  const adj = [...adjustments].sort((a, b) => a.playedOn.localeCompare(b.playedOn) || a.seq - b.seq);
  let ai = 0;
  const applyAdjustmentsBefore = (playedOn: string | null, seq: number) => {
    while (ai < adj.length && (playedOn == null || adj[ai].playedOn < playedOn || (adj[ai].playedOn === playedOn && adj[ai].seq < seq))) {
      const a = adj[ai++];
      const s = ensure(a.member);
      s.rating += a.delta;
      s.peakRating = Math.max(s.peakRating, s.rating);
      s.tier = tierFor(s.rating, rules.tiers);
    }
  };
  for (const m of ordered) {
    applyAdjustmentsBefore(m.playedOn, m.seq);
    const red = ensure(m.red);
    const white = ensure(m.white);
    const ri = countIppons(m.redMarks);
    const wi = countIppons(m.whiteMarks);
    const outcome = m.outcome ?? decideOutcome(ri, wi);
    const draw = outcome === "draw";
    const winnerIppons = outcome === "white" ? wi : ri;
    const loserIppons = outcome === "white" ? ri : wi;
    const M =
      ipponFactor(winnerIppons, loserIppons, draw, rules.elo) *
      timeFactor(m.durationSec, draw, m.encho, rules.elo);

    const sRed: 0 | 0.5 | 1 = outcome === "red" ? 1 : draw ? 0.5 : 0;
    const sWhite = (1 - sRed) as 0 | 0.5 | 1;
    // Buffs/nerfs shift the expectation: a buffed win earns less, a nerfed loss costs less.
    const boutRules = resolveRules(m.modifiers);
    const eRed = isPlainRules(boutRules)
      ? undefined
      : adjustedExpected(expectedScore(red.rating, white.rating, rules.elo.scale), boutRules, m.regulationSec ?? rules.elo.regulationSec);
    const eloRed = eloUpdate(red.rating, white.rating, red.matches, sRed, M, rules.elo, eRed);
    const eloWhite = eloUpdate(white.rating, red.rating, white.matches, sWhite, M, rules.elo, eRed == null ? undefined : 1 - eRed);
    // A Normal bout (Sò, 2026-12-04) is recorded but Elo doesn't move.
    const unranked = m.ranked === false;
    const uRed = unranked ? { ...eloRed, after: red.rating } : eloRed;
    const uWhite = unranked ? { ...eloWhite, after: white.rating } : eloWhite;

    // The fighters' SHC stake (flat bet with win tax, or the older Elo-scaled rule).
    const stake = shiaiStake(rules.shc, m.bet, m.playedOn, sRed, uRed.expected, M);
    const shcRed = stake.red;
    const shcWhite = stake.white;

    const apply = (s: Standing, side: "red" | "white", opp: Standing, u: typeof uRed, score: number, forI: number, agI: number, marks: string[], shc: number) => {
      s.history.push({
        matchId: m.id, playedOn: m.playedOn, side, opponent: opp.id,
        result: score === 1 ? "W" : score === 0.5 ? "D" : "L",
        ipponsFor: forI, ipponsAgainst: agI,
        ratingBefore: s.rating, ratingAfter: u.after,
        expected: u.expected, k: u.k, multiplier: u.multiplier,
        shcDelta: shc, tierBefore: s.tier.name, strikes: {},
        fullTime: Boolean(m.encho) || (m.durationSec != null && m.durationSec >= (m.regulationSec ?? rules.elo.regulationSec) - 1),
      });
      const line = s.history[s.history.length - 1];
      s.matches += 1;
      if (!unranked) s.rankedMatches += 1;
      if (score === 1) s.wins += 1; else if (score === 0.5) s.draws += 1; else s.losses += 1;
      s.ipponsFor += forI;
      s.ipponsAgainst += agI;
      for (const mk of marks) {
        const t = markTarget(mk);
        if (t) { s.targets[t] += 1; line.strikes![t] = (line.strikes![t] ?? 0) + 1; }
      }
      s.shcFromMatches += shc;
    };
    apply(red, "red", white, uRed, sRed, ri, wi, m.redMarks, shcRed);
    apply(white, "white", red, uWhite, sWhite, wi, ri, m.whiteMarks, shcWhite);
    for (const [s, u] of [[red, uRed], [white, uWhite]] as const) {
      s.rating = u.after;
      s.peakRating = Math.max(s.peakRating, s.rating);
      s.tier = tierFor(s.rating, rules.tiers);
    }
  }
  applyAdjustmentsBefore(null, 0);
  return table;
}
