/**
 * A title's icon (Sò, 2026-12-04): an emoji, or an uploaded image (stored as its public URL). Defaults to ★.
 * Level 3+ set them on Tiers & achievements → Title icons.
 */
export function TitleIcon({ icon }: { icon?: string | null }) {
  if (icon && /^https:\/\//.test(icon))
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={icon} alt="" aria-hidden className="inline-block h-[1.15em] w-[1.15em] rounded-sm object-contain align-[-0.2em]" />;
  return <span aria-hidden>{icon || "★"}</span>;
}
