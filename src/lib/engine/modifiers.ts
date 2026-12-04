/**
 * Buffs and nerfs (Shinsei Challengers marketplace effects) as scoring rules.
 * A modifier is bought by one player; a buff applies to the buyer, a nerf to
 * the opponent. On the scoreboard everything resolves to per-side rules.
 */
import type { Side, Strike } from "./live";

export interface SideRules {
  /** Points each ippon is worth (buff "1 ippon counts as 2" → 2). */
  ipponValue: number;
  /** Points needed to win outright (sanbon shobu = 2; nerf → 3). */
  ipponToWin: number;
  /** Whole points on the board at Hajime. */
  headStart: number;
  /** Half-ippon head start: wins the bout if the score is level at time-up. */
  halfPoint: boolean;
  /** Hansoku already standing at Hajime (2 → opponent starts with an H ippon). */
  startHansoku: number;
  /** Targets that do not score for this side. */
  bannedTargets: Strike[];
  /** This side's next N valid ippon are cancelled (toriketsu). */
  toriketsu: number;
  /** Rules that are recorded but not enforced by the scoreboard (Extra Life, shinai/kamae bans). */
  notes: string[];
}

export const BASE_RULES: SideRules = { ipponValue: 1, ipponToWin: 2, headStart: 0, halfPoint: false, startHansoku: 0, bannedTargets: [], toriketsu: 0, notes: [] };

export type ModifierKind = "buff" | "nerf";

export interface ModifierDef {
  key: string;
  label: string;
  kind: ModifierKind;
  /** Name of the matching marketplace item, if any. */
  shopItem?: string;
  /** Effect on the side it lands on (buyer for buffs, opponent for nerfs). */
  effect: Partial<Omit<SideRules, "notes">> & { note?: string };
}

export const MODIFIERS: ModifierDef[] = [
  { key: "half_head", label: "½ ippon head start", kind: "buff", shopItem: "0.5 Ippon head start", effect: { halfPoint: true } },
  { key: "one_head", label: "1 ippon head start", kind: "buff", shopItem: "1 Ippon head start", effect: { headStart: 1 } },
  { key: "double_ippon", label: "Each ippon counts ×2", kind: "buff", effect: { ipponValue: 2 } },
  { key: "extra_life", label: "Extra Life", kind: "buff", shopItem: "Extra Life", effect: { note: "Extra Life (rule TBD)" } },
  { key: "need3", label: "Opponent needs 3 ippon", kind: "nerf", effect: { ipponToWin: 3 } },
  { key: "hansoku1", label: "Opponent starts with 1 hansoku", kind: "nerf", shopItem: "1 Hansoku", effect: { startHansoku: 1 } },
  { key: "hansoku2", label: "Opponent starts with 2 hansoku", kind: "nerf", shopItem: "2 Hansoku", effect: { startHansoku: 2 } },
  { key: "toriketsu", label: "1 toriketsu on opponent", kind: "nerf", shopItem: "1 Toriketsu", effect: { toriketsu: 1 } },
  { key: "no_men", label: "Opponent's men doesn't count", kind: "nerf", shopItem: "No Men count", effect: { bannedTargets: ["M"] } },
  { key: "no_kote", label: "Opponent's kote doesn't count", kind: "nerf", shopItem: "No Kote count", effect: { bannedTargets: ["K"] } },
  { key: "force_shinai", label: "Force opponent's shinai", kind: "nerf", shopItem: "Force use shinai", effect: { note: "Shinai chosen by opponent" } },
  { key: "ban_shinai", label: "Ban opponent's shinai", kind: "nerf", shopItem: "Ban shinai", effect: { note: "Shinai of choice banned" } },
  { key: "ban_kamae", label: "Ban a kamae", kind: "nerf", shopItem: "Ban kamae", effect: { note: "A kamae is banned" } },
  { key: "no_do", label: "Opponent's dō doesn't count", kind: "nerf", shopItem: "No Dou count", effect: { bannedTargets: ["D"] } },
  { key: "no_tsuki", label: "Opponent's tsuki doesn't count", kind: "nerf", shopItem: "No Tsuki count", effect: { bannedTargets: ["T"] } },
  { key: "no_hiki", label: "Opponent's hiki waza doesn't count", kind: "nerf", shopItem: "No Hiki count", effect: { note: "Hiki waza doesn't count (shinpan call)" } },
  { key: "no_oji", label: "No oji waza for opponent", kind: "nerf", shopItem: "No Oji waza", effect: { note: "No oji waza (shinpan call)" } },
  { key: "no_chasing", label: "Opponent can't chase", kind: "nerf", shopItem: "No Chasing", effect: { note: "No chasing (shinpan call)" } },
];

/** A modifier applied in a bout: who bought it. */
export interface AppliedModifier { key: string; by: Side }

export type BoutRules = Record<Side, SideRules>;

const other = (s: Side): Side => (s === "red" ? "white" : "red");

/** Combine applied modifiers into per-side rules. Unknown keys are ignored. */
export function resolveRules(applied: AppliedModifier[] = [], defs: ModifierDef[] = MODIFIERS): BoutRules {
  const out: BoutRules = { red: { ...BASE_RULES, bannedTargets: [], notes: [] }, white: { ...BASE_RULES, bannedTargets: [], notes: [] } };
  for (const a of applied) {
    const def = defs.find((d) => d.key === a.key);
    if (!def) continue;
    const r = out[def.kind === "buff" ? a.by : other(a.by)];
    const e = def.effect;
    if (e.ipponValue) r.ipponValue = Math.max(r.ipponValue, e.ipponValue);
    if (e.ipponToWin) r.ipponToWin = Math.max(r.ipponToWin, e.ipponToWin);
    if (e.headStart) r.headStart += e.headStart;
    if (e.halfPoint) r.halfPoint = true;
    if (e.startHansoku) r.startHansoku = Math.min(2, r.startHansoku + e.startHansoku);
    if (e.toriketsu) r.toriketsu += e.toriketsu;
    if (e.bannedTargets) for (const t of e.bannedTargets) if (!r.bannedTargets.includes(t)) r.bannedTargets.push(t);
    if (e.note) r.notes.push(e.note);
  }
  return out;
}

export const isPlainRules = (r: BoutRules) =>
  (["red", "white"] as const).every((s) => {
    const x = r[s];
    return x.ipponValue === 1 && x.ipponToWin === 2 && x.headStart === 0 && !x.halfPoint && x.startHansoku === 0 && x.bannedTargets.length === 0 && x.toriketsu === 0;
  });

/** The modifier a market item turns into, matched by name (case-insensitive). */
export const modifierForItem = (name: string, defs: ModifierDef[] = MODIFIERS) => defs.find((d) => d.shopItem && d.shopItem.toLowerCase() === name.trim().toLowerCase());
