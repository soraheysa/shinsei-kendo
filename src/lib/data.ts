/**
 * Data access. With Supabase env vars set, reads the live database as the
 * signed-in user. Without them, serves a read-only DEMO built from the
 * imported Google Sheet history so the site can be previewed anywhere.
 */
import { frameFor, materialFor, type Material } from "./engine/plates";
import { DEFAULT_TITLES, shownTitle } from "./engine/season";
import { DEFAULT_ACHIEVEMENTS } from "./engine/achievements";
import { SHC_DEFAULT_KEYS } from "./engine/shcStats";
import { applySemester, clubToday } from "@/lib/engine/semester";
import type { TeamPlan } from "@/lib/engine/team";
import { cache } from "react";
import { allRows } from "./allRows";
import { SHINSEI_RULES, seedRatingFromLegacy } from "./engine/defaults";
import { LEGACY_ROSTER, parseLegacyPsv, slugify } from "./engine/legacyImport";
import { replay, type RatingAdjustment, type Standing } from "./engine/replay";
import type { MatchRecord, Outcome, RuleSet } from "./engine/types";
import type { AppliedModifier } from "./engine/modifiers";
import { LEGACY_PSV } from "./demo/legacyPsv";
import { supabaseConfigured, supabaseServer, supabaseService } from "./supabase/server";

/** Access levels: owner (1), admin (2), board (3: EMB / BoA / BoT), shiaisha (4), non_shiaisha (5).
 *  recorder / coach / emb / member are legacy values kept for old rows. */
export type Role = "owner" | "admin" | "board" | "shiaisha" | "non_shiaisha" | "recorder" | "coach" | "emb" | "member";
export type Board = "emb" | "boa" | "bot";
export type BoardPosition = "head" | "deputy" | "member" | "cfo";
export interface BoardSeat { memberId: string; board: Board; position: BoardPosition }

export const LEVELS: { role: Role; label: string; level: number; hint: string }[] = [
  { role: "owner", label: "Owner", level: 1, hint: "Full access and ownership" },
  { role: "admin", label: "Admin", level: 2, hint: "Full access" },
  { role: "board", label: "Board of Management", level: 3, hint: "Access depends on their board" },
  { role: "shiaisha", label: "Shiaisha", level: 4, hint: "Can challenge other bogu and bet" },
  { role: "non_shiaisha", label: "Non-shiaisha", level: 5, hint: "Can bet on bouts" },
];
export const BOARDS: { key: Board; label: string; hint: string }[] = [
  { key: "emb", label: "EMB", hint: "Full access except Elo adjustment; approves members. Can't join another board." },
  { key: "boa", label: "BoA", hint: "Full access except member approval and Elo adjustment; disciplinary actions." },
  { key: "bot", label: "BoT", hint: "Full access except member approval and SHC granting; Elo changes need Admin approval." },
];
export const levelLabel = (r: Role | null | undefined) =>
  LEVELS.find((l) => l.role === r)?.label ?? (r === "member" ? "Shiaisha" : r ? `${r[0].toUpperCase()}${r.slice(1)} (legacy)` : "—");

export type Perm = "manage" | "approve_members" | "grant_shc" | "adjust_elo" | "propose_elo" | "discipline" | "grade";
type Who = { role: Role | null; boards?: Board[]; recorder?: boolean } | null | undefined;

/** Mirrors public.can() in the database (migrations 0009, 0012). */
export function can(who: Who, perm: Perm): boolean {
  if (!who?.role) return false;
  const r = who.role, b = who.boards ?? [];
  if (r === "owner" || r === "admin") return true;
  const board = r === "board";
  switch (perm) {
    case "manage": return ["recorder", "coach", "emb"].includes(r) || (board && b.length > 0);
    case "approve_members": return r === "emb" || (board && b.includes("emb"));
    case "grant_shc": return r === "emb" || (board && (b.includes("emb") || b.includes("boa")));
    case "propose_elo": return board && b.includes("bot");
    case "discipline": return board && b.includes("boa");
    /** Assign grades and confirm grade claims: BoT and above. */
    case "grade": return board && b.includes("bot");
    default: return false;
  }
}
/** Court admin: can log bouts and start challenges. */
/** Logs shiai: anyone who can manage, or a member with the Recorder flag (Sò, 2026-12-04; SQL 20). */
export const isRecorder = (w: Who) => can(w, "manage") || Boolean(w?.recorder);
export const isCoach = (w: Who) => can(w, "manage");
export const isAdmin = (w: Who) => w?.role === "owner" || w?.role === "admin";
/** Approves new members (EMB). */
export const isEmb = (w: Who) => can(w, "approve_members");
export const isOfficial = (w: Who) => can(w, "manage");

export interface Member {
  id: string;
  /** The sign-in profile linked to this member, if any. */
  profileId?: string | null;
  slug: string;
  name: string;
  role: Role;
  dan: number | null;
  kendoSince: string | null;
  style?: string | null;
  isBank: boolean;
  /** false once removed from the club list (history is kept). */
  active?: boolean;
  startRating: number | null;
  membershipNo?: number | null;
  referralCode?: string | null;
  referredBy?: string | null;
  bogu?: boolean;
  /** Can log shiai whatever their level (SQL 20). */
  recorder?: boolean;
  /** Auto-accepts incoming challenges (SQL 23). */
  openForChallenge?: boolean;
  /** Auto-accept incoming Normal (practice) challenges. */
  openForNormal?: boolean;
  pronouns?: string | null;
  /** Public URL of the profile photo. */
  avatarUrl?: string | null;
  /** Western star sign key (from the birth date). */
  zodiac?: string | null;
  /** When the member first got bogu status (YYYY-MM-DD). */
  boguSince?: string | null;
  /** "3kyu", "1dan" … */
  grade?: string | null;
  /** false = entered by the member before grades were board-assigned. */
  gradeVerified?: boolean;
  /** Equipped skins by slot: { plate: shop_item_id, … } (SQL 30). */
  equipped?: Record<string, string>;
}

/** A 2 kyu+ grade claimed with a certificate, waiting for BoT and above. */
export interface GradeClaim {
  id: string;
  profileId: string | null;
  memberId: string | null;
  registrationId: string | null;
  grade: string;
  issuedOn: string;
  issuedPlace: string;
  certificatePath: string;
  /** pending → approved | rejected | withdrawn */
  status: string;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
}

/** One change to a member's grade. */
export interface GradeEvent { id: string; memberId: string; from: string | null; to: string | null; source: "claim" | "assigned"; note: string | null; createdAt: string }

/** On the club list: not the bank, not removed. */
export const isListed = (m: { isBank: boolean; active?: boolean }) => !m.isBank && m.active !== false;

export interface Notification {
  id: number;
  /** In the inbox Archive tab (SQL 26). */
  archivedAt?: string | null;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface LedgerRow {
  id: number | string;
  from: string | null;
  to: string | null;
  amount: number;
  kind: string;
  memo: string | null;
  createdAt: string;
}

export interface ShopItem {
  id: string;
  category: "buff" | "nerf" | "item" | "haya_skip" | "haya_grant";
  name: string;
  description: string | null;
  price: number | null;
  unit: string | null;
}

/** A skin product (shop_items.category = "skin", SQL 30), hidden ones included so owned skins keep working. */
export interface SkinItem {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  skinType: string;
  /** Public URL of the art, if the skin has a file. */
  assetUrl: string | null;
  meta: Record<string, unknown>;
  creatorId: string | null;
  creatorShare: number | null;
  active: boolean;
  createdAt: string | null;
}

export interface OrderRow {
  id: string;
  memberId: string;
  targetId: string | null;
  lines: { item_id: string; name: string; qty: number; price: number }[];
  total: number;
  status: string;
  note: string | null;
  createdAt: string;
  /** Item orders: which approval they wait for (EMB CFO, then Head of EMB). */
  stage?: "cfo" | "head" | null;
}

/** A change to what a member owns from the market (+ bought, − used). */
/** A task members complete for SHC; Level 3 and above confirm claims (Sò, 2026-12-04). */
export interface Task { id: string; title: string; description: string | null; reward: number; repeatable: boolean; active: boolean; createdAt: string; category: string; subtype: string | null;
  postedAs: string; posterMember: string | null; approval: "pending" | "approved" | "rejected"; escrow: number; fee: number;
  /** Bounty quests: the player to beat (or score on). */
  target: string | null;
  /** Donation quests pay per unit (Sò, 2026-12-04): reward is per unit, maxUnits caps the payout (always set on a personal one). */
  unitLabel: string | null; maxUnits: number | null;
  /** Taikai quests (SQL 27): the members it's for, and the tournament day. */
  forMembers: string[]; eventOn: string | null }
/** A member waiting in a matchmaking queue (Sò, 2026-12-04). */
export interface QueueEntry { id: string; memberId: string; ranked: boolean; format: "individual" | "team"; teamSize: number; /** The other side's size (uneven team matches, SQL 24). */ vsSize: number; stake: number; pairing: "elo" | "random"; createdAt: string }
/** active = picked, pending = reported done, approved/rejected by Level 3+, abandoned by the member. */
export interface TaskClaim { id: string; taskId: string; memberId: string; note: string | null; status: "active" | "pending" | "approved" | "rejected" | "abandoned"; decidedAt: string | null; createdAt: string; doneAt: string | null; penalty: number;
  /** Donation quests: units reported by the member, and units the confirmer accepted and paid. */
  units: number | null; paidUnits: number | null }

export interface InventoryMove {
  id: string; memberId: string; itemId: string | null; name: string; category: string; qty: number;
  reason: string | null; orderId: string | null; challengeId: string | null; createdAt: string;
}

/** A buff/nerf a fighter brings to a challenge from their inventory. */
export interface ChallengeModifier { key: string; by: string; item: string; moveId?: string }

export interface Assessment {
  id: string;
  memberId: string;
  coachId: string | null;
  assessedOn: string;
  scores: Record<string, number>;
  remark: string | null;
  visibleToMember: boolean;
}

export interface BodyMetric {
  id: string;
  memberId: string;
  measuredOn: string;
  metrics: Record<string, number>;
}

export interface BuyBack {
  id: string;
  memberId: string;
  level: number;
  challenge: string;
  reward: number;
  status: string;
  createdAt: string;
  completedAt: string | null;
}

export interface Registration {
  id: string;
  profileId: string;
  memberType: string;
  email: string;
  rmitEmail: boolean;
  displayName: string;
  fullName: string | null;
  referralCodeUsed: string | null;
  referredBy: string | null;
  feeDue: number;
  paymentReference: string | null;
  paymentSubmittedAt: string | null;
  adminNote: string | null;
  /** pending_payment → payment_submitted → approved | rejected | withdrawn */
  status: string;
  createdAt: string;
  /** A 2 kyu+ grade stated at sign-up without a certificate (unverified until BoT checks one). */
  declaredGrade: string | null;
}

/** Private profile fields (own row, or everyone's for board and coaches). */
export interface MemberDetails {
  memberId: string;
  fullName: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  studentId: string | null;
  previousDojo: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  medicalNotes: string | null;
  gradeIssuedOn?: string | null;
  gradeIssuedPlace?: string | null;
  certificatePath?: string | null;
  vkfNumber?: string | null;
}

export interface PendingMatch extends MatchRecord {
  status: string;
  recordedBy: string | null;
  teamMatchId?: string | null;
  teamPosition?: string | null;
}

export interface Challenge {
  id: string;
  challenger: string;
  opponent: string;
  stake: number;
  message: string | null;
  proposedFor: string | null;
  /** pending → accepted → live → done; or declined / cancelled / void */
  status: string;
  matchId: string | null;
  createdAt: string;
  respondedAt: string | null;
  /** Set for a team bout on the upcoming list. */
  team?: TeamPlan | null;
  /** Buffs/nerfs the fighters used from their inventory. */
  modifiers?: ChallengeModifier[];
  /** Profile that created it (a court admin for practice bouts and team matches). */
  createdBy?: string | null;
  /** Ranked bouts move Elo; Normal ones don't (Sò, 2026-12-04). */
  ranked?: boolean;
  /** Team challenges: who has accepted (member id → true). */
  accepts?: Record<string, boolean>;
  /** Team challenges: each player's SHC share. */
  pool?: Record<string, number> | null;
}

export interface BetRow {
  id: string;
  challengeId: string;
  memberId: string;
  side: "red" | "white" | "draw";
  amount: number;
  odds: number;
  status: string;
  payout: number | null;
  createdAt: string;
}

/** A team shiai (X vs Y). Its bouts are ordinary matches linked by teamMatchId. */
export interface TeamMatch {
  id: string;
  playedOn: string;
  format: "positional" | "kachinuki";
  redName: string;
  whiteName: string;
  redLineup: string[];
  whiteLineup: string[];
  daihyosen: boolean;
  status: string;
  winner: "red" | "white" | "draw" | null;
  summary: { wins?: Record<"red" | "white", number>; ippons?: Record<"red" | "white", number>; reason?: string };
  createdAt: string;
}

export interface BoardWallet { board: Board; id: string; name: string }

export interface DojoData {
  mode: "demo" | "live";
  dojo: { id: string; slug: string; name: string; currency: string };
  rules: RuleSet;
  members: Member[];
  matches: MatchRecord[]; // confirmed only, ordered
  pending: PendingMatch[];
  ledger: LedgerRow[];
  shop: ShopItem[];
  /** Skin products, hidden ones included. */
  skins: SkinItem[];
  orders: OrderRow[];
  assessments: Assessment[];
  bodyMetrics: BodyMetric[];
  buyBacks: BuyBack[];
  /** Applications visible to this user (own, or all for admins). */
  registrations: Registration[];
  /** Private member details visible to this user. */
  details: MemberDetails[];
  /** My in-app notifications, newest first. */
  notifications: Notification[];
  /** Team shiai, newest first. */
  teamMatches: TeamMatch[];
  /** Challenges, newest first (red = challenger, white = opponent). */
  challenges: Challenge[];
  bets: BetRow[];
  ratingAdjustments: RatingAdjustment[];
  /** Full event logs of live-recorded bouts, by match id. */
  events: Record<string, unknown[]>;
  boards: BoardSeat[];
  /** Grade claims visible to this user (own, or all for BoT and above / EMB), newest first. */
  gradeClaims: GradeClaim[];
  /** Grade history, oldest first. */
  gradeEvents: GradeEvent[];
  inventory: InventoryMove[];
  tasks: Task[];
  taskClaims: TaskClaim[];
  /** Members waiting for an automatic match (SQL 23). */
  queue: QueueEntry[];
  /** Special training check-ins (SQL 28): count as activity for decay. */
  trainingCheckIns: { memberId: string; at: string }[];
  /** Regular practice check-ins (SQL 34): one per member per practice day. */
  practiceCheckIns?: { memberId: string; on: string; at: string }[];
  /** Event check-ins (SQL 32), with whether that event counts as activity (decay) and toward the Event-goer achievement. */
  eventCheckIns: { memberId: string; at: string; eventId: string; activity: boolean; achievement: boolean }[];
  /** Board wallets (SQL 19): ledger accounts that pay a board's quests. */
  boardWallets: BoardWallet[];
  /** Elo changes proposed by BoT, waiting for owner/admin approval. */
  pendingAdjustments: { id: string; member: string; delta: number; reason: string; createdAt: string }[];
  me: { profileId: string; memberId: string | null; role: Role | null; email: string | null; boards: Board[]; bogu: boolean; recorder: boolean } | null;
}

export const DEFAULT_SHOP: Omit<ShopItem, "id">[] = [
  { category: "buff", name: "0.5 Ippon head start", description: "Start the bout with half an ippon.", price: null, unit: "per bout" },
  { category: "buff", name: "1 Ippon head start", description: "Start the bout one ippon up.", price: null, unit: "per bout" },
  { category: "buff", name: "Extra Life", description: "Survive one losing bout result.", price: null, unit: "per bout" },
  { category: "nerf", name: "Force use shinai", description: "Opponent must use a shinai you choose.", price: null, unit: "per bout" },
  { category: "nerf", name: "1 Hansoku", description: "Opponent starts with one hansoku.", price: null, unit: "per bout" },
  { category: "nerf", name: "2 Hansoku", description: "Opponent starts with two hansoku.", price: null, unit: "per bout" },
  { category: "nerf", name: "1 Toriketsu", description: "One of opponent's ippon is cancelled.", price: null, unit: "per bout" },
  { category: "nerf", name: "Ban shinai", description: "Opponent may not use their shinai of choice.", price: null, unit: "per bout" },
  { category: "nerf", name: "Ban kamae", description: "Opponent may not use a chosen kamae.", price: null, unit: "per bout" },
  { category: "nerf", name: "No Men count", description: "Opponent's men does not score.", price: null, unit: "per bout" },
  { category: "nerf", name: "No Kote count", description: "Opponent's kote does not score.", price: null, unit: "per bout" },
  { category: "nerf", name: "No Dou count", description: "Opponent's do does not score.", price: null, unit: "per bout" },
  { category: "nerf", name: "No Tsuki count", description: "Opponent's tsuki does not score.", price: null, unit: "per bout" },
  { category: "nerf", name: "No Hiki count", description: "Opponent's hiki-waza does not score.", price: null, unit: "per bout" },
  { category: "nerf", name: "No Chasing", description: "Opponent may not chase after a strike.", price: null, unit: "per bout" },
  { category: "nerf", name: "No Oji waza", description: "Opponent's oji-waza does not score.", price: null, unit: "per bout" },
  { category: "item", name: "Shinai", description: "A shinai from the club store.", price: null, unit: "each" },
  { category: "item", name: "Lanyard", description: "Shinsei lanyard.", price: null, unit: "each" },
  { category: "item", name: "Tote Bag", description: "Shinsei tote bag.", price: null, unit: "each" },
  { category: "haya_skip", name: "Skip hayasuburi", description: "Skip hayasuburi reps you owe.", price: null, unit: "per 10 haya" },
  { category: "haya_grant", name: "Grant hayasuburi", description: "Assign hayasuburi reps to another member.", price: null, unit: "per 10 haya" },
];

/** Current SHC on the sheet (Tier Ranking!G) on 2026-12-03, used as opening balances. */
export const LEGACY_SHC: Record<string, number> = {
  "Sò": 78, "Dũng": 80, "Thông": 3, "Khoa (nitou)": 52, "Bảo": 74, "Khoa (itto)": 166, "An": 135,
  "Kevin": 115, "Châu": 100, "Trung": 125, "Mizuki": 237, "Phanh": 118, "Thư": 100, "Hiếu": 100, "Duy": 17,
};

function demoData(slug: string): DojoData | null {
  if (slug !== "shinsei") return null;
  const members: Member[] = LEGACY_ROSTER.map((r, i) => ({
    id: slugify(r.name), slug: slugify(r.name), name: r.name,
    role: i === 0 ? "owner" : "member", dan: r.dan, kendoSince: `${r.since}-01`, isBank: false,
    startRating: seedRatingFromLegacy(r.startScore),
  }));
  members.push({ id: "bank", slug: "central-bank", name: "Central Bank", role: "admin", dan: null, kendoSince: null, isBank: true, startRating: null });
  const ledger: LedgerRow[] = [
    { id: "o-bank", from: null, to: "bank", amount: 5000, kind: "opening", memo: "Central Bank reserve (sheet)", createdAt: "2026-02-23T00:00:00Z" },
    ...LEGACY_ROSTER.map((r) => ({
      id: `o-${slugify(r.name)}`, from: null, to: slugify(r.name), amount: LEGACY_SHC[r.name],
      kind: "opening", memo: "Carried over from Google Sheet (Tier Ranking, Current SHC)", createdAt: "2026-12-03T00:00:00Z",
    })),
  ];
  return {
    mode: "demo",
    dojo: { id: "demo-shinsei", slug: "shinsei", name: "RMIT Shinsei Kendo Club", currency: "SHC" },
    rules: SHINSEI_RULES,
    members,
    matches: parseLegacyPsv(LEGACY_PSV),
    pending: [],
    ledger,
    shop: DEFAULT_SHOP.map((s, i) => ({ ...s, id: `item-${i}` })),
    skins: [],
    orders: [],
    assessments: [],
    bodyMetrics: [],
    buyBacks: [],
    registrations: [],
    details: [],
    notifications: [],
    teamMatches: [],
    challenges: [],
    bets: [],
    ratingAdjustments: [],
    boards: [], gradeClaims: [], gradeEvents: [], inventory: [], tasks: [], taskClaims: [], boardWallets: [], queue: [], trainingCheckIns: [], eventCheckIns: [],
    pendingAdjustments: [],
    events: {},
    me: null,
  };
}

export const loadDojo = cache(async (slug: string): Promise<DojoData | null> => {
  if (!supabaseConfigured()) return demoData(slug);
  const sb = await supabaseServer();
  // The auth check and the club lookup run side by side (one round trip less per page).
  // getClaims() verifies the sign-in token locally with Supabase's cached public key (no Auth server trip;
  // Sò 2026-12-16 speed pass). Old shared-secret projects fall back to asking the Auth server.
  return buildDojo(sb, slug, sb.auth.getClaims().then(({ data }) => {
    const c = data?.claims;
    return c?.sub ? { id: c.sub, email: typeof c.email === "string" ? c.email : undefined } : null;
  }));
});

/**
 * The public ladder teaser (Sò 2026-12-16): signed-out visitors see only the top N by Elo.
 * Reads with the service key (members are hidden from anon by RLS) and returns nothing but
 * name, tier and rating, so no other member data leaves the server.
 */
export const loadPublicTop = cache(async (slug: string, n = 3): Promise<{ name: string; rating: number; tier: Standing["tier"] }[]> => {
  if (!supabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return [];
  const d = await buildDojo(supabaseService(), slug, null);
  if (!d) return [];
  const listed = new Set(d.members.filter((m) => isListed(m)).map((m) => m.id));
  return [...standings(d).values()].filter((r) => listed.has(r.id) && r.matches > 0)
    .sort((a, b) => b.rating - a.rating).slice(0, n)
    .map((r) => ({ name: r.name, rating: r.rating, tier: r.tier }));
});

type Sb = Awaited<ReturnType<typeof supabaseServer>> | ReturnType<typeof supabaseService>;

type AuthUser = { id: string; email?: string } | null;

async function buildDojo(sb: Sb, slug: string, userOrPromise: AuthUser | Promise<AuthUser>): Promise<DojoData | null> {
  const [{ data: dojo }, user] = await Promise.all([sb.from("dojos").select("*").eq("slug", slug).maybeSingle(), Promise.resolve(userOrPromise)]);
  if (!dojo) return null;
  const auth = { user };
  // Whole-table loads page past Supabase's silent 1,000-row cap (balances = sum of every ledger row).
  const [members, matches, ledger, shop, orders, season, assessments, bodyMetrics, buyBacks, regs, notes, details, teams, challenges, bets, adjustments, boards, claims, gradeEvents, inventory, tasks, taskClaims, queue, checkIns, eventCheckIns, practice] = await Promise.all([
    allRows((f, t) => sb.from("members").select("*").eq("dojo_id", dojo.id).order("created_at").order("id").range(f, t)),
    allRows((f, t) => sb.from("matches").select("*").eq("dojo_id", dojo.id).in("status", ["confirmed", "pending", "disputed"]).order("played_on").order("seq").order("id").range(f, t)),
    allRows((f, t) => sb.from("ledger").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(f, t)),
    allRows((f, t) => sb.from("shop_items").select("*").eq("dojo_id", dojo.id).order("sort").order("id").range(f, t)),
    allRows((f, t) => sb.from("orders").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(f, t)),
    sb.from("seasons").select("id, season_entries(member_id, start_rating)").eq("dojo_id", dojo.id).eq("is_active", true).maybeSingle(),
    allRows((f, t) => sb.from("assessments").select("*").eq("dojo_id", dojo.id).order("assessed_on").order("id").range(f, t)),
    allRows((f, t) => sb.from("body_metrics").select("*").eq("dojo_id", dojo.id).order("measured_on").order("id").range(f, t)),
    allRows((f, t) => sb.from("buy_backs").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(f, t)),
    allRows((f, t) => sb.from("registrations").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(f, t)),
    sb.from("notifications").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).limit(150),
    allRows((f, t) => sb.from("member_details").select("*").eq("dojo_id", dojo.id).order("member_id").range(f, t)),
    sb.from("team_matches").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).limit(50),
    sb.from("challenges").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).limit(200),
    sb.from("bets").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).limit(1000),
    allRows((f, t) => sb.from("rating_adjustments").select("*").eq("dojo_id", dojo.id).order("played_on").order("seq").order("id").range(f, t)),
    allRows((f, t) => sb.from("board_memberships").select("*").eq("dojo_id", dojo.id).order("id").range(f, t)),
    // Missing tables (migration 0012 not run yet) just mean no claims or history.
    sb.from("grade_claims").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).limit(300),
    allRows((f, t) => sb.from("grade_events").select("*").eq("dojo_id", dojo.id).order("created_at").order("id").range(f, t)),
    // Missing table (migration 0013 not run yet) just means empty inventories.
    allRows((f, t) => sb.from("inventory_moves").select("*").eq("dojo_id", dojo.id).order("created_at").order("id").range(f, t)),
    // Missing tables (migration 0014 not run yet) just mean no tasks.
    allRows((f, t) => sb.from("tasks").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(f, t)),
    // Every claim (Sò 2026-12-16: quest history must be complete, so no 500-row cap).
    allRows((f, t) => sb.from("task_claims").select("*").eq("dojo_id", dojo.id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(f, t)),
    // Matchmaking queue (SQL 23); missing table = empty.
    allRows((f, t) => sb.from("match_queue").select("*").eq("dojo_id", dojo.id).eq("status", "waiting").order("created_at").order("id").range(f, t)),
    // Special training check-ins (SQL 28); missing table = none.
    allRows((f, t) => sb.from("training_attendance").select("member_id, checked_in_at").eq("dojo_id", dojo.id).not("checked_in_at", "is", null).order("id").range(f, t)),
    // Event check-ins (SQL 32; service-only tables, only ids and times leave here); missing table = none.
    auth.user && process.env.SUPABASE_SERVICE_ROLE_KEY ? allRows((f, t) => supabaseService().from("event_rsvps").select("member_id, checked_in_at, event_id, events!inner(counts_activity, counts_achievement, status)")
      .eq("dojo_id", dojo.id).not("checked_in_at", "is", null).eq("events.status", "published").order("id").range(f, t)) : Promise.resolve({ data: [] }),
    // Regular practice check-ins (SQL 34); missing table = none.
    allRows((f, t) => sb.from("practice_checkins").select("id, member_id, practice_on, checked_in_at").eq("dojo_id", dojo.id).order("id").range(f, t)),
  ]);
  const boardRows: BoardSeat[] = (boards.data ?? []).map((b) => ({ memberId: b.member_id, board: b.board, position: b.position }));
  const startRatings = new Map<string, number | null>(
    ((season.data?.season_entries as { member_id: string; start_rating: number | null }[] | undefined) ?? []).map((e) => [e.member_id, e.start_rating]),
  );
  const toRecord = (m: Record<string, unknown>): PendingMatch => ({
    id: m.id as string, playedOn: m.played_on as string, seq: (m.seq as number) ?? 0,
    red: m.red_id as string, white: m.white_id as string,
    redMarks: (m.red_marks as string[]) ?? [], whiteMarks: (m.white_marks as string[]) ?? [],
    durationSec: (m.duration_sec as number | null) ?? null, encho: Boolean(m.encho), bet: (m.bet as number) ?? 0,
    status: m.status as string, recordedBy: (m.recorded_by as string | null) ?? null,
    modifiers: Array.isArray(m.modifiers) ? (m.modifiers as AppliedModifier[]) : [],
    outcome: (m.outcome as Outcome | null) ?? null,
    regulationSec: (m.regulation_sec as number | null) ?? null,
    teamMatchId: (m.team_match_id as string | null) ?? null,
    teamPosition: (m.team_position as string | null) ?? null,
    ranked: m.ranked !== false,
  });
  const allMatches = (matches.data ?? []).map(toRecord);
  const events: Record<string, unknown[]> = {};
  for (const m of matches.data ?? []) if (Array.isArray(m.events) && m.events.length) events[m.id] = m.events;
  const memberRows: Member[] = (members.data ?? []).filter((m) => !m.wallet_board).map((m) => ({
    id: m.id, profileId: m.profile_id ?? null, slug: m.slug, name: m.display_name, role: m.role, dan: m.dan, kendoSince: m.kendo_since, style: m.style ?? null, isBank: m.is_bank,
    startRating: startRatings.get(m.id) ?? null,
    membershipNo: m.membership_no ?? null, referralCode: m.referral_code ?? null, referredBy: m.referred_by ?? null,
    bogu: Boolean(m.bogu), recorder: Boolean(m.recorder), openForChallenge: Boolean(m.open_for_challenge), openForNormal: Boolean(m.open_for_normal), boguSince: m.bogu_since ?? null, pronouns: m.pronouns ?? null, zodiac: m.zodiac ?? null,
    avatarUrl: m.avatar_path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${m.avatar_path}` : null, grade: m.grade ?? null, gradeVerified: Boolean(m.grade_verified), active: m.active !== false,
    equipped: (m.equipped as Record<string, string> | null) ?? {},
  }));
  const meRow = auth.user ? (members.data ?? []).find((m) => m.profile_id === auth.user!.id && m.active !== false) : undefined;
  return {
    mode: "live",
    dojo: { id: dojo.id, slug: dojo.slug, name: dojo.name, currency: dojo.currency_code },
    rules: applySemester(mergeRules(dojo.rules as Partial<RuleSet>), clubToday()),
    members: memberRows,
    boardWallets: (members.data ?? []).filter((m) => m.wallet_board).map((m) => ({ board: m.wallet_board as Board, id: m.id, name: m.display_name })),
    matches: allMatches.filter((m) => m.status === "confirmed"),
    pending: allMatches.filter((m) => m.status !== "confirmed"),
    ledger: (ledger.data ?? []).map((l) => ({ id: l.id, from: l.from_member, to: l.to_member, amount: l.amount, kind: l.kind, memo: l.memo, createdAt: l.created_at })),
    // Products other than skins (and card packs later) are the classic market; hidden items stay out of it.
    shop: (shop.data ?? []).filter((s) => s.active && s.category !== "skin" && s.category !== "card_pack").map((s) => ({ id: s.id, category: s.category, name: s.name, description: s.description, price: s.price, unit: s.unit })),
    skins: (shop.data ?? []).filter((s) => s.category === "skin").map((s) => ({
      id: s.id, name: s.name, description: s.description, price: s.price, skinType: s.skin_type ?? "", meta: (s.meta as Record<string, unknown>) ?? {},
      assetUrl: s.asset_path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/skins/${s.asset_path}` : null,
      creatorId: s.creator_member_id ?? null, creatorShare: s.creator_share != null ? Number(s.creator_share) : null, active: s.active !== false, createdAt: s.created_at ?? null,
    })),
    orders: (orders.data ?? []).map((o) => ({ id: o.id, memberId: o.member_id, targetId: o.target_member_id, lines: o.lines, total: o.total, status: o.status, note: o.note, createdAt: o.created_at, stage: o.stage ?? null })),
    assessments: (assessments.data ?? []).map((a) => ({ id: a.id, memberId: a.member_id, coachId: a.coach_id, assessedOn: a.assessed_on, scores: a.scores ?? {}, remark: a.remark, visibleToMember: a.visible_to_member })),
    bodyMetrics: (bodyMetrics.data ?? []).map((b) => ({ id: b.id, memberId: b.member_id, measuredOn: b.measured_on, metrics: b.metrics ?? {} })),
    buyBacks: (buyBacks.data ?? []).map((b) => ({ id: b.id, memberId: b.member_id, level: b.level, challenge: b.challenge, reward: b.reward, status: b.status, createdAt: b.created_at, completedAt: b.completed_at })),
    registrations: (regs.data ?? []).map((r) => ({
      id: r.id, profileId: r.profile_id, memberType: r.member_type, email: r.email, rmitEmail: r.rmit_email,
      displayName: r.display_name, fullName: r.full_name, referralCodeUsed: r.referral_code_used, referredBy: r.referred_by,
      feeDue: r.fee_due ?? 0, paymentReference: r.payment_reference, paymentSubmittedAt: r.payment_submitted_at, adminNote: r.admin_note,
      status: r.status, createdAt: r.created_at, declaredGrade: r.declared_grade ?? null,
    })),
    details: (details.data ?? []).map((x) => ({
      memberId: x.member_id, fullName: x.full_name, phone: x.phone, dateOfBirth: x.date_of_birth, studentId: x.student_id,
      previousDojo: x.previous_dojo, emergencyName: x.emergency_name, emergencyPhone: x.emergency_phone, medicalNotes: x.medical_notes,
      gradeIssuedOn: x.grade_issued_on ?? null, gradeIssuedPlace: x.grade_issued_place ?? null, certificatePath: x.certificate_path ?? null, vkfNumber: x.vkf_number ?? null,
    })),
    notifications: (notes.data ?? []).map((n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, readAt: n.read_at, createdAt: n.created_at, archivedAt: n.archived_at ?? null })),
    // Missing table (migration 0006 not run yet) just means no team matches.
    teamMatches: (teams.data ?? []).map((t) => ({
      id: t.id, playedOn: t.played_on, format: t.format, redName: t.red_name, whiteName: t.white_name,
      redLineup: t.red_lineup ?? [], whiteLineup: t.white_lineup ?? [], daihyosen: t.daihyosen, status: t.status,
      winner: t.winner, summary: t.summary ?? {}, createdAt: t.created_at,
    })),
    challenges: (challenges.data ?? []).map((c) => ({
      id: c.id, challenger: c.challenger_id, opponent: c.opponent_id, stake: c.stake ?? 0, message: c.message, proposedFor: c.proposed_for,
      status: c.status, matchId: c.match_id, createdAt: c.created_at, respondedAt: c.responded_at, team: (c.team as TeamPlan | null) ?? null, modifiers: (c.modifiers as ChallengeModifier[] | null) ?? [], createdBy: c.created_by ?? null,
      ranked: c.ranked !== false, accepts: (c.accepts as Record<string, boolean> | null) ?? {}, pool: (c.pool as Record<string, number> | null) ?? null,
    })),
    bets: (bets.data ?? []).map((b) => ({
      id: b.id, challengeId: b.challenge_id, memberId: b.member_id, side: b.side, amount: b.amount, odds: Number(b.odds),
      status: b.status, payout: b.payout, createdAt: b.created_at,
    })),
    ratingAdjustments: (adjustments.data ?? []).filter((a) => (a.status ?? "approved") === "approved")
      .map((a) => ({ id: a.id, member: a.member_id, delta: Number(a.delta), playedOn: a.played_on, seq: a.seq ?? 0 })),
    pendingAdjustments: (adjustments.data ?? []).filter((a) => a.status === "pending")
      .map((a) => ({ id: a.id, member: a.member_id, delta: Number(a.delta), reason: a.reason, createdAt: a.created_at })),
    boards: boardRows,
    gradeClaims: (claims.data ?? []).map((c) => ({
      id: c.id, profileId: c.profile_id, memberId: c.member_id, registrationId: c.registration_id, grade: c.grade,
      issuedOn: c.issued_on, issuedPlace: c.issued_place, certificatePath: c.certificate_path, status: c.status,
      note: c.note, createdAt: c.created_at, decidedAt: c.decided_at,
    })),
    inventory: (inventory.data ?? []).map((v) => ({ id: v.id, memberId: v.member_id, itemId: v.shop_item_id, name: v.item_name, category: v.category, qty: v.qty, reason: v.reason, orderId: v.order_id, challengeId: v.challenge_id, createdAt: v.created_at })),
    tasks: (tasks.data ?? []).map((t) => ({ id: t.id, title: t.title, description: t.description, reward: t.reward, repeatable: Boolean(t.repeatable), active: t.active !== false, createdAt: t.created_at, category: t.category ?? "chore", subtype: t.subtype ?? null,
      postedAs: t.posted_as ?? "club", posterMember: t.poster_member ?? null, approval: t.approval ?? "approved", escrow: t.escrow ?? 0, fee: t.fee ?? 0, target: t.target_member ?? null, unitLabel: t.unit_label ?? null, maxUnits: t.max_units ?? null,
      forMembers: t.for_members ?? [], eventOn: t.event_on ?? null })),
    taskClaims: (taskClaims.data ?? []).map((c) => ({ id: c.id, taskId: c.task_id, memberId: c.member_id, note: c.note, status: c.status, decidedAt: c.decided_at, createdAt: c.created_at, doneAt: c.done_at ?? null, penalty: c.penalty ?? 0, units: c.units ?? null, paidUnits: c.paid_units ?? null })),
    queue: (queue.data ?? []).map((q) => ({ id: q.id, memberId: q.member_id, ranked: q.ranked !== false, format: q.format, teamSize: q.team_size ?? 1, vsSize: q.vs_size ?? q.team_size ?? 1, stake: q.stake ?? 0, pairing: q.pairing === "random" ? "random" : "elo", createdAt: q.created_at })),
    trainingCheckIns: (checkIns.data ?? []).map((c) => ({ memberId: c.member_id, at: c.checked_in_at })),
    practiceCheckIns: (practice.data ?? []).map((c) => ({ memberId: c.member_id, on: c.practice_on, at: c.checked_in_at })),
    eventCheckIns: ((eventCheckIns.data ?? []) as unknown as { member_id: string; checked_in_at: string; event_id: string; events: { counts_activity: boolean; counts_achievement: boolean } }[])
      .map((c) => ({ memberId: c.member_id, at: c.checked_in_at, eventId: c.event_id, activity: c.events?.counts_activity !== false, achievement: c.events?.counts_achievement === true })),
    gradeEvents: (gradeEvents.data ?? []).map((g) => ({ id: g.id, memberId: g.member_id, from: g.from_grade, to: g.to_grade, source: g.source, note: g.note, createdAt: g.created_at })),
    events,
    me: auth.user ? {
      profileId: auth.user.id, memberId: meRow?.id ?? null, role: meRow?.role ?? null, email: auth.user.email ?? null,
      boards: meRow ? boardRows.filter((b) => b.memberId === meRow.id).map((b) => b.board) : [], bogu: Boolean(meRow?.bogu), recorder: Boolean(meRow?.recorder),
    } : null,
  };
}

/** Adds defaults introduced later (SHC titles and achievements) to a club's saved list, unless an admin removed them. */
function withNewDefaults<T extends { key: string }>(saved: T[] | undefined, defaults: T[], retired: string[]): T[] | undefined {
  if (!saved) return saved;
  const have = new Set(saved.map((a) => a.key));
  const add = defaults.filter((a) => SHC_DEFAULT_KEYS.includes(a.key) && !have.has(a.key) && !retired.includes(a.key));
  return add.length ? [...saved, ...add] : saved;
}

export function mergeRules(r: Partial<RuleSet> | null): RuleSet {
  const x = r ?? {};
  const retired = x.retiredDefaults ?? [];
  return {
    // Keep every other stored key (achievements, awards, titles, closed seasons…).
    ...x,
    achievements: withNewDefaults(x.achievements, DEFAULT_ACHIEVEMENTS as NonNullable<RuleSet["achievements"]>, retired),
    titles: withNewDefaults(x.titles, DEFAULT_TITLES as NonNullable<RuleSet["titles"]>, retired),
    elo: { ...SHINSEI_RULES.elo, ...x.elo },
    shc: { ...SHINSEI_RULES.shc, ...x.shc },
    tiers: x.tiers ?? SHINSEI_RULES.tiers,
    coaching: { ...SHINSEI_RULES.coaching, ...x.coaching },
    recorder: { ...SHINSEI_RULES.recorder, ...x.recorder },
    registration: { ...SHINSEI_RULES.registration, ...x.registration },
    betting: { ...SHINSEI_RULES.betting, ...x.betting },
    extras: { ...x.extras },
    semesters: x.semesters ?? [],
  };
}

/** Last day each member fought a confirmed bout. */
/**
 * Each member's last activity date (YYYY-MM-DD) for inactivity decay (Sò, 2026-12-04): a recorded bout,
 * taking a quest, or completing one (reported done or confirmed). So non-bogu members stay active through quests.
 * Special training check-ins count too (Sò, 2026-12-08).
 */
export function lastActive(d: DojoData): Map<string, string> {
  const out = new Map<string, string>();
  const see = (id: string, day: string | null | undefined) => { if (day && (out.get(id) ?? "") < day.slice(0, 10)) out.set(id, day.slice(0, 10)); };
  for (const m of d.matches) for (const id of [m.red, m.white]) see(id, m.playedOn);
  for (const c of d.taskClaims) {
    see(c.memberId, c.createdAt);
    if (c.doneAt) see(c.memberId, c.doneAt);
    if (c.status === "approved") see(c.memberId, c.decidedAt);
  }
  for (const c of d.trainingCheckIns ?? []) see(c.memberId, clubToday(new Date(c.at)));
  // Regular practice check-in counts too (Sò 2026-12-16).
  for (const c of d.practiceCheckIns ?? []) see(c.memberId, c.on);
  // Event check-ins count when the event's type says so (Sò, 2026-12-15).
  for (const c of d.eventCheckIns ?? []) if (c.activity) see(c.memberId, clubToday(new Date(c.at)));
  return out;
}

export function balances(d: DojoData): Map<string, number> {
  let b = balancesMemo.get(d);
  if (!b) {
    b = new Map<string, number>();
    for (const l of d.ledger) {
      if (l.to) b.set(l.to, (b.get(l.to) ?? 0) + l.amount);
      if (l.from) b.set(l.from, (b.get(l.from) ?? 0) - l.amount);
    }
    balancesMemo.set(d, b);
  }
  return new Map(b);
}

// The full Elo replay and the ledger sum are the heaviest work on a page, and the layout, the page and every
// plate asked for them again. Compute once per loaded club (one request), hand out a copy of the map.
const standingsMemo = new WeakMap<DojoData, Map<string, Standing>>();
const balancesMemo = new WeakMap<DojoData, Map<string, number>>();

export function standings(d: DojoData): Map<string, Standing> {
  let table = standingsMemo.get(d);
  if (!table) {
    const players = d.members.filter((m) => !m.isBank).map((m) => ({ id: m.id, name: m.name, startShc: 0, startRating: m.startRating ?? undefined }));
    table = replay(players, d.matches, d.rules, d.ratingAdjustments);
    standingsMemo.set(d, table);
  }
  return new Map(table);
}

/** Everyone fighting in a challenge (both players, or both team lineups). */
export function challengeFighters(c: Challenge): string[] {
  return c.team ? [...c.team.red.players, ...c.team.white.players].filter(Boolean) : [c.challenger, c.opponent];
}

/** Display names for the two sides of a challenge. */
export function challengeSides(c: Challenge, name: (id: string) => string): { red: string; white: string } {
  return c.team ? { red: c.team.red.name, white: c.team.white.name } : { red: name(c.challenger), white: name(c.opponent) };
}

/** Chosen title (if any) to show next to a member's name. */
/** A title as shown next to a name: its name and icon (custom icon or ★). */
export interface ShownTitle { name: string; icon: string | null }
/** A title's icon by title key, or by the title's name for awards made before the key mattered. */
export const titleIconOf = (d: DojoData, key: string) => d.rules.titleIcons?.[key] ?? null;
export const titleOf = (d: DojoData, memberId: string): ShownTitle | null => {
  const name = shownTitle(d.rules.titleAwards, d.rules.shownTitles, memberId);
  if (!name) return null;
  const pick = d.rules.shownTitles?.[memberId] ?? "";
  const key = (d.rules.titleAwards ?? []).find((a) => a.member === memberId && `${a.season}:${a.title}` === pick)?.title;
  return { name, icon: key ? titleIconOf(d, key) : null };
};

/** What a member owns from the market right now (items with a positive count). */
export function holdings(d: DojoData, memberId: string): { itemId: string | null; name: string; category: string; qty: number }[] {
  const m = new Map<string, { itemId: string | null; name: string; category: string; qty: number }>();
  for (const v of d.inventory) {
    if (v.memberId !== memberId) continue;
    const k = v.itemId ?? v.name;
    const cur = m.get(k) ?? { itemId: v.itemId, name: v.name, category: v.category, qty: 0 };
    cur.qty += v.qty;
    m.set(k, cur);
  }
  return [...m.values()].filter((x) => x.qty > 0).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/** A board's wallet (null until SQL 19 has run). */
export const boardWallet = (d: DojoData, board: string) => d.boardWallets.find((w) => w.board === board) ?? null;
/** Who sees a board wallet: owner/admin, that board's Head and Deputy, and the EMB CFO for the EMB wallet. */
export const seesBoardWallet = (d: DojoData, board: string) => {
  if (!d.me) return false;
  if (isAdmin(d.me)) return true;
  return d.boards.some((b) => b.memberId === d.me!.memberId && b.board === board && (b.position === "head" || b.position === "deputy" || (board === "emb" && b.position === "cfo")));
};

/** EMB seat holders by position (for the item-order approval chain). */
export const embSeats = (d: DojoData, position: BoardPosition) => d.boards.filter((b) => b.board === "emb" && b.position === position).map((b) => b.memberId);

/** Who may approve an item order at its stage (EMB CFO, then Head of EMB). Falls back to owner/admin when the seat is empty. */
export function orderApprovers(d: DojoData, stage: "cfo" | "head" | null | undefined): string[] {
  const seats = embSeats(d, stage === "cfo" ? "cfo" : "head");
  return seats.length ? seats : d.members.filter((m) => !m.isBank && (m.role === "owner" || m.role === "admin")).map((m) => m.id);
}

/** A bogu rental request (Sò, 2026-12-04): an order whose note is "bogu_rent:<period>", confirmed by the EMB. */
export const isBoguRental = (o: { note: string | null }) => !!o.note?.startsWith("bogu_rent:");

/** Who may decide an order now: bogu rentals any EMB member, the owner or an admin; item orders the CFO, then the Head of EMB. */
export function orderDeciders(d: DojoData, o: { note: string | null; stage?: "cfo" | "head" | null }): string[] {
  if (!isBoguRental(o)) return orderApprovers(d, o.stage ?? "head");
  const emb = new Set(d.boards.filter((b) => b.board === "emb").map((b) => b.memberId));
  return d.members.filter((m) => !m.isBank && m.active !== false && (m.role === "owner" || m.role === "admin" || m.role === "emb" || emb.has(m.id))).map((m) => m.id);
}

/** Level 3 and above: owner, admin, or a board member (confirms tasks, manages bogu). */
export const isLevel3 = (w: Who) => !!w?.role && ["owner", "admin", "board"].includes(w.role);

/** Board seat positions a member holds (for the semester payout bonus). */
export const seatPositions = (d: DojoData, memberId: string) => d.boards.filter((b) => b.memberId === memberId).map((b) => b.position as string);

/** Number with thousands separators (1,234). */
export const fmtNum = (n: number) => Math.round(n).toLocaleString("en-US");

/** Rental periods a member has already paid bogu rental for. */
export const rentedPeriods = (d: DojoData, memberId: string) => [
  ...d.inventory.filter((v) => v.memberId === memberId && v.category === "bogu_rent" && v.qty > 0 && v.reason?.startsWith("bogu_rent:")).map((v) => v.reason!.slice("bogu_rent:".length)),
  // A request waiting for the EMB counts too, so it can't be sent twice.
  ...d.orders.filter((o) => o.memberId === memberId && o.status === "pending" && isBoguRental(o)).map((o) => o.note!.slice("bogu_rent:".length)),
];

/**
 * The grade that counts (Sò, 2026-12-04): a grade the Board of Training hasn't verified is treated as no grade.
 * (Demo data has no verification flag, so its grades count.)
 */
export const countedGrade = (m: { grade?: string | null; dan?: number | null; gradeVerified?: boolean }): { grade: string | null; dan: number } =>
  m.gradeVerified === false ? { grade: null, dan: 0 } : { grade: m.grade ?? (m.dan ? `${m.dan}dan` : null), dan: m.dan ?? 0 };

/** Plate material for a member (by verified grade), for the small badge next to their name. */
export const materialOf = (d: DojoData, memberId: string): Material | null => {
  const m = d.members.find((x) => x.id === memberId);
  if (!m || m.isBank) return null;
  const g = countedGrade(m);
  return materialFor(g.grade, g.dan);
};
/** Board border for a member's plate. */
export const frameOf = (d: DojoData, memberId: string) => frameFor(d.boards.filter((b) => b.memberId === memberId));
