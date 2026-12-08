import type { DojoData, SkinItem } from "./data";
import { HEX_RE, nameColorProblems, themeProblems, type SkinType, type ThemeMeta } from "./engine/skins";

/** Skins each member owns (inventory count > 0), computed once per request. */
const ownedCache = new WeakMap<DojoData, Map<string, Set<string>>>();
export function ownedSkins(d: DojoData): Map<string, Set<string>> {
  let m = ownedCache.get(d);
  if (m) return m;
  const ids = new Set(d.skins.map((s) => s.id));
  const count = new Map<string, number>();
  for (const v of d.inventory) if (v.itemId && ids.has(v.itemId)) count.set(`${v.memberId}|${v.itemId}`, (count.get(`${v.memberId}|${v.itemId}`) ?? 0) + v.qty);
  m = new Map();
  for (const [k, n] of count) {
    if (n <= 0) continue;
    const [member, item] = k.split("|");
    if (!m.has(member)) m.set(member, new Set());
    m.get(member)!.add(item);
  }
  ownedCache.set(d, m);
  return m;
}
export const ownsSkin = (d: DojoData, memberId: string, itemId: string) => ownedSkins(d).get(memberId)?.has(itemId) ?? false;

/** What a member looks like: the skins they have equipped and still own. */
export interface Look {
  plate?: string; badge?: string; banner?: string; hanko?: string; koban?: string;
  nameColors?: string[];
  theme?: ThemeMeta;
}

export function equippedSkin(d: DojoData, memberId: string, slot: SkinType): SkinItem | null {
  const m = d.members.find((x) => x.id === memberId);
  const id = m?.equipped?.[slot];
  if (!id || !ownsSkin(d, memberId, id)) return null;
  const s = d.skins.find((x) => x.id === id);
  return s && s.skinType === slot ? s : null;
}

export function lookOf(d: DojoData, memberId: string): Look | null {
  const m = d.members.find((x) => x.id === memberId);
  if (!m?.equipped || !Object.keys(m.equipped).length) return null;
  const look: Look = {};
  for (const slot of ["plate", "badge", "banner", "hanko", "koban"] as const) {
    const s = equippedSkin(d, memberId, slot);
    if (s?.assetUrl) look[slot] = s.assetUrl;
  }
  const name = equippedSkin(d, memberId, "name");
  const colors = name?.meta.colors;
  if (Array.isArray(colors) && !nameColorProblems(colors).length) look.nameColors = (colors as string[]).filter((c) => HEX_RE.test(c));
  const theme = equippedSkin(d, memberId, "theme");
  if (theme && !themeProblems(theme.meta as unknown as ThemeMeta).length) look.theme = theme.meta as unknown as ThemeMeta;
  return Object.keys(look).length ? look : null;
}
