import { DEFAULT_STAMINA_TESTS, DEFAULT_STAMINA_WINDOW } from "./stamina";
import { DEFAULT_ENTRY } from "./entry";
import type { RuleSet } from "./types";

/**
 * Default rule set for Shinsei Kendo Club. Every dojo stores its own copy
 * (dojos.rules JSON) so a future club can tune it without code changes.
 * Elo parameters follow the club's Kendo Elo spec. Tier bands and the SHC
 * stake scale are PROPOSALS pending confirmation.
 */
export const SHINSEI_RULES: RuleSet = {
  elo: {
    defaultRating: 1200,
    scale: 400,
    kNumerator: 800,
    kOffset: 20,
    kFloor: 10,
    ipponFactor: { win20: 1.5, win21: 1.2, win10: 1.1, winOther: 1.0, draw11: 1.1, draw00: 1.0 },
    regulationSec: 90,
    timeWeight: 0.5,
  },
  shc: {
    mode: "elo-stake",
    stakeScale: 2, // old rule, only for bouts before flatStakeFrom
    // Sò 2026-12-03: the stake is a straight bet; the winner pays 8% of it to the house.
    flatStakeFrom: "2026-12-03",
    winTax: 0.08,
    semesterIncome: 100, // matches the 100 SHC every member started the sheet season with
    // Sò 2026-12-16: congratulation bonus from the bank for new bogu and promotions (engine/promotion.ts).
    promotionBonus: { bogu: 20, "2kyu": 20, "1kyu": 20, "1dan": 20, "2dan": 25, "3dan": 35, "4dan": 50, "5dan": 70, "6dan": 100 },
    expiryDays: null,
    // Sò 2026-12-03: % based inactivity decay; a full semester (~4 months) inactive wipes the balance.
    // startsOn: inactivity is counted from the platform launch, not from the last sheet bout.
    decay: { percentPerDay: 3, graceDays: 14, wipeAfterDays: 120, startsOn: "2026-12-03" },
    // PLACEHOLDER challenges: the club will set the real ladder.
    buyBack: {
      windowDays: 120,
      levels: [
        { challenge: "100 hayasuburi in one set", reward: 50 },
        { challenge: "200 hayasuburi + 5 rounds kirikaeshi", reward: 50 },
        { challenge: "300 hayasuburi + 10 rounds kirikaeshi", reward: 50 },
        { challenge: "500 hayasuburi + 3 min kakari-geiko", reward: 50 },
      ],
    },
  },
  coaching: {
    dimensions: ["Kamae & posture", "Footwork", "Seme", "Timing & maai", "Shikake-waza", "Oji-waza", "Zanshin", "Kiai & spirit", "Stamina", "Shiai mindset"],
    bodyMetrics: [
      { key: "height_cm", label: "Height", unit: "cm", higherIsBetter: null },
      { key: "weight_kg", label: "Weight", unit: "kg", higherIsBetter: null },
      { key: "reach_cm", label: "Arm reach", unit: "cm", higherIsBetter: null },
      { key: "grip_kg", label: "Grip strength", unit: "kg", higherIsBetter: true },
      { key: "pull_kg", label: "Pull strength", unit: "kg", higherIsBetter: true },
      { key: "plank_s", label: "Plank hold", unit: "s", higherIsBetter: true },
      { key: "resting_hr", label: "Resting heart rate", unit: "bpm", higherIsBetter: false },
    ],
    // Push-ups / hayasuburi in 1 min and the 2.4 km run moved to the stamina log (Sò 2026-12-19).
    stamina: DEFAULT_STAMINA_TESTS,
    staminaWindow: DEFAULT_STAMINA_WINDOW,
  },
  recorder: {
    hansokuReasons: [
      "Out of bounds (jōgai)",
      "Dropped shinai",
      "Touching opponent's shinai",
      "Wakare-related hansoku",
      "Slamming shinai on the floor",
      "Passive play / stalling",
      "Overly aggressive or rough play",
      "Improper tsubazeriai",
      "Other",
    ],
    cancelReasons: [
      "Celebration / gattsu pose",
      "Not enough quality after kōgi",
      "Bad zanshin",
      "Wrong target / not datotsu-bui",
      "Hit with the wrong part of the shinai",
      "Recorder error",
      "Other",
    ],
    techniques: [
      "Men", "Kote", "Dō", "Tsuki",
      "Debana men", "Debana kote", "Kote-men", "Nidan waza", "Harai men", "Harai kote",
      "Hiki men", "Hiki kote", "Hiki dō",
      "Men kaeshi dō", "Kote kaeshi men", "Men suriage men", "Kote suriage men", "Men nuki dō", "Men uchi otoshi",
      "Katate waza", "Jōdan", "Nitō", "Aiuchi decision",
    ],
    // Waza by the target that scored (Sò: the list must follow the ippon; stances are not waza).
    techniquesByTarget: {
      M: ["Tobikomi men", "Debana men", "Harai men", "Kote-men", "Hiki men", "Men suriage men", "Kote suriage men", "Kote kaeshi men", "Kote nuki men", "Katate men", "Hari men", "Katsugi men", "Maki men", "Dō uchiotoshi men", "Hiki men after a block", "Renzoku waza", "Nidan / sandan waza", "Aiuchi decision"],
      K: ["Kote", "Debana kote", "Harai kote", "Hiki kote", "Men suriage kote", "Kote suriage kote", "Katate kote", "Hari kote", "Osae kote", "Katsugi kote", "Hiki kote after a block", "Renzoku waza", "Nidan / sandan waza", "Aiuchi decision"],
      D: ["Dō", "Hiki dō", "Men kaeshi dō", "Men nuki dō", "Gyaku dō", "Katate dō", "Hiki dō after a block", "Renzoku waza", "Nidan / sandan waza", "Aiuchi decision"],
      T: ["Morote tsuki", "Katate tsuki", "Debana tsuki", "Men suriage tsuki", "Nidan / sandan waza"],
    },
    boutLengths: [90, 120, 180, 300],
  },
  registration: {
    studentDomains: ["rmit.edu.vn"],
    requireReferralCode: false,
    // Most applicants are already club members, so no fee by default. A fee > 0
    // turns on the bank-transfer step for that type.
    memberTypes: [
      { key: "rmit", label: "RMIT student / staff", fee: 0 },
      { key: "alumni", label: "RMIT alumni", fee: 0 },
      { key: "other", label: "Others", fee: 0 },
    ],
    feeCurrency: "VND",
    bank: null,
    referralReward: 50,
    newcomerBonus: 0,
    // Sò, 2026-12-08: 4 kyu+ bogu, 3 kyu+ shiaisha, absolute entry Elo by grade (no 1200 baseline).
    entry: DEFAULT_ENTRY,
  },
  // Spectator betting against the house at fair odds from the win estimate;
  // 16% tax on winnings (Sò 2026-12-03). Stake limits and odds cap are placeholders.
  betting: {
    enabled: true, winTax: 0.16, minStake: 1, maxStake: 100, maxOdds: 10,
    // Sò 2026-12-17: a fighter with under 15 ranked bouts = winnings × 0.25.
    newcomer: { minBouts: 15, factor: 0.25 },
  },
  // Legacy bands translated with rating = 1200 + 2 × Rank Points
  // (180 → 1560, 140 → 1480, 100 → 1400, 60 → 1320, 20 → 1240).
  tiers: [
    { rank: 1, name: "Challenger", role: "Dai Senpai", min: 1560, bonus: 100 },
    { rank: 2, name: "Diamond", role: "Senior Senpai", min: 1480, bonus: 80 },
    { rank: 3, name: "Platinum", role: "Junior Senpai", min: 1400, bonus: 60 },
    { rank: 4, name: "Gold", role: "Senior Kouhai", min: 1320, bonus: 40 },
    { rank: 5, name: "Silver", role: "Junior Kouhai", min: 1240, bonus: 25 },
    { rank: 6, name: "Bronze", role: "New Bogu", min: 0, bonus: 10 },
  ],
};

/** Seed a player's opening Elo from their legacy season-start Rank Points. */
export const seedRatingFromLegacy = (rankPoints: number) => 1200 + 2 * rankPoints;
