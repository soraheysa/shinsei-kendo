/** Notification refs: `?ref=<kind>:<id>` in a notification link names the item it asks someone to decide. */
export const REF_KINDS = ["grade", "order", "reg", "quest_post", "quest_claim", "elo", "event", "exam_results"] as const;
export type RefKind = (typeof REF_KINDS)[number];
export type Ref = { kind: RefKind; id: string };

/** Adds the ref to a link, before any #hash. Elo batches join their ids with ".". */
export function refLink(link: string, kind: RefKind, id: string): string {
  const [path, hash] = link.split("#");
  return `${path}${path.includes("?") ? "&" : "?"}ref=${kind}:${id}${hash ? `#${hash}` : ""}`;
}

export function refOf(link: string | null | undefined): Ref | null {
  if (!link) return null;
  const m = link.match(/[?&]ref=([a-z_]+):([0-9a-f.-]+)/i);
  if (m && (REF_KINDS as readonly string[]).includes(m[1])) return { kind: m[1] as RefKind, id: m[2] };
  // Quest proposals sent before refs existed link to #approve-<task id>.
  const q = link.match(/#approve-([0-9a-f-]{36})$/i);
  return q ? { kind: "quest_post", id: q[1] } : null;
}

