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
  effect: ModifierEffect;
  /** Group key (Sò, 2026-12-04): groups set how many from the same group can land on one fighter. */
  group?: string | null;
  /** Switched off by the owner/admin: can't be used in new bouts. */
  enabled?: boolean;
}
export type ModifierEffect = Partial<Omit<SideRules, "notes">> & { note?: string };

/**
 * A named group of buffs/nerfs (Sò, 2026-12-04). `max` = how many different modifiers from the group can land
 * on the same fighter in one bout: 1 makes the group OR (only one of them), null means no limit.
 */
export interface ModifierGroup { key: string; name: string; max: number | null }

export const DEFAULT_GROUPS: ModifierGroup[] = [
  { key: "ippon_bans", name: "Ippon bans", max: 2 },
  { key: "head_start", name: "Head start", max: 1 },
  { key: "start_hansoku", name: "Starting hansoku", max: 1 },
];
const DEFAULT_GROUP_OF: Record<string, string> = {
  no_men: "ippon_bans", no_kote: "ippon_bans", no_do: "ippon_bans", no_tsuki: "ippon_bans",
  half_head: "head_start", one_head: "head_start", hansoku1: "start_hansoku", hansoku2: "start_hansoku",
};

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

/**
 * A modifier applied in a bout: who bought it. When saved, the kind and effect are copied in so
 * later edits to the catalog don't change past bouts.
 */
export interface AppliedModifier { key: string; by: Side; kind?: ModifierKind; effect?: ModifierEffect; label?: string }

/** The club's catalog: stored edits (rules.modifiers) or the built-in list, with the default groups. */
export function modifierCatalog(r: { modifiers?: ModifierDef[]; modifierGroups?: ModifierGroup[] } | undefined): { defs: ModifierDef[]; groups: ModifierGroup[] } {
  const defs = r?.modifiers?.length ? r.modifiers : MODIFIERS.map((m) => ({ ...m, group: DEFAULT_GROUP_OF[m.key] ?? null }));
  const groups = r?.modifierGroups ?? DEFAULT_GROUPS;
  return { defs, groups };
}

/** Copy each applied modifier's kind and effect from the catalog (unknown keys are dropped). */
export const withEffects = (applied: AppliedModifier[], defs: ModifierDef[]): AppliedModifier[] =>
  applied.flatMap((a) => { const d = defs.find((x) => x.key === a.key); return d ? [{ key: a.key, by: a.by, kind: d.kind, effect: d.effect, label: d.label }] : []; });

/**
 * Group limits (Sò, 2026-12-04): for each group with a max, count the different modifiers from that group that
 * land on the same fighter (buffs on the buyer, nerfs on the opponent). Returns a problem, or null if it's fine.
 */
export function groupProblem(applied: { key: string; by: Side }[], defs: ModifierDef[], groups: ModifierGroup[]): string | null {
  for (const g of groups) {
    if (g.max == null) continue;
    for (const target of ["red", "white"] as const) {
      const keys = new Set(applied.filter((a) => {
        const d = defs.find((x) => x.key === a.key);
        return d?.group === g.key && (d.kind === "buff" ? a.by : other(a.by)) === target;
      }).map((a) => a.key));
      if (keys.size > g.max) return g.max === 1
        ? `${g.name}: only one of these can apply to the same fighter.`
        : `${g.name}: at most ${g.max} can apply to the same fighter.`;
    }
  }
  return null;
}

/** Would adding this modifier break a group limit? (For greying out choices.) */
export const wouldBreakGroup = (applied: { key: string; by: Side }[], add: { key: string; by: Side }, defs: ModifierDef[], groups: ModifierGroup[]) =>
  groupProblem([...applied, add], defs, groups);

export type BoutRules = Record<Side, SideRules>;

function other(s: Side): Side { return s === "red" ? "white" : "red"; }

/** Combine applied modifiers into per-side rules. Unknown keys are ignored. */
export function resolveRules(applied: AppliedModifier[] = [], defs: ModifierDef[] = MODIFIERS): BoutRules {
  const out: BoutRules = { red: { ...BASE_RULES, bannedTargets: [], notes: [] }, white: { ...BASE_RULES, bannedTargets: [], notes: [] } };
  for (const a of applied) {
    // A saved bout carries its own copy of the effect; otherwise look it up.
    const def = a.effect && a.kind ? { kind: a.kind, effect: a.effect } : defs.find((d) => d.key === a.key);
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
export const modifierForItem = (name: string, defs: ModifierDef[] = MODIFIERS) => defs.find((d) => d.enabled !== false && d.shopItem && d.shopItem.toLowerCase() === name.trim().toLowerCase());

const TARGETS = ["M", "K", "D", "T"] as const;
/** Check an edited catalog before saving. */
export function validateModifierCatalog(defs: ModifierDef[], groups: ModifierGroup[]): string | null {
  const gk = new Set<string>();
  for (const g of groups) {
    if (!g.name.trim()) return "Every group needs a name.";
    if (!/^[a-z0-9_]{1,40}$/.test(g.key) || gk.has(g.key)) return `Group "${g.name}" has a bad or duplicate id.`;
    if (g.max != null && !(Number.isInteger(g.max) && g.max >= 1 && g.max <= 10)) return `${g.name}: the limit must be 1 to 10, or blank for no limit.`;
    gk.add(g.key);
  }
  const keys = new Set<string>();
  for (const d of defs) {
    if (!d.label.trim()) return "Every buff/nerf needs a name.";
    if (!/^[a-z0-9_]{1,40}$/.test(d.key) || keys.has(d.key)) return `${d.label} has a bad or duplicate id.`;
    keys.add(d.key);
    if (d.kind !== "buff" && d.kind !== "nerf") return `${d.label}: pick buff or nerf.`;
    if (d.group && !gk.has(d.group)) return `${d.label}: its group doesn't exist.`;
    const e = d.effect ?? {};
    if (e.ipponValue != null && !(e.ipponValue >= 1 && e.ipponValue <= 3)) return `${d.label}: points per ippon must be 1 to 3.`;
    if (e.ipponToWin != null && !(e.ipponToWin >= 1 && e.ipponToWin <= 5)) return `${d.label}: ippon to win must be 1 to 5.`;
    if (e.headStart != null && !(e.headStart >= 0 && e.headStart <= 2)) return `${d.label}: head start must be 0 to 2.`;
    if (e.startHansoku != null && !(e.startHansoku >= 0 && e.startHansoku <= 2)) return `${d.label}: starting hansoku must be 0 to 2.`;
    if (e.toriketsu != null && !(e.toriketsu >= 0 && e.toriketsu <= 3)) return `${d.label}: toriketsu must be 0 to 3.`;
    if (e.bannedTargets && e.bannedTargets.some((t) => !TARGETS.includes(t as (typeof TARGETS)[number]))) return `${d.label}: unknown target.`;
  }
  return null;
}
