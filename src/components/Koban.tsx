/**
 * Koban (小判), the face of SHC (Sò, 2026-12-04), from Sò's design in the SHC Figma file
 * (kx8UUI3IwMZSpBUQf8pq30, frame "SHC - 10", node 77:6657): a tall gold pill with hammered stripes, dragonflies,
 * the RMIT 新生 seal at the top, the script legend and the round red seal at the bottom. The face is exported to
 * public/brand/koban.webp with the printed "1" removed; the amount is set in its place in the same glossy script.
 * `Koban` is the wallet coin; `KobanIcon` is the inline mark for SHC amounts.
 */
export function Koban({ amount, currency = "SHC", className = "", face }: { amount: string; currency?: string; className?: string; face?: string | null }) {
  const n = amount.length;
  const size = n <= 2 ? 40 : n <= 3 ? 32 : n <= 5 ? 24 : n <= 7 ? 18 : 14;
  return (
    <div className={`koban relative inline-block aspect-[8/15] [container-type:inline-size] ${className}`} role="img" aria-label={`${amount} ${currency}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={face || "/brand/koban.webp"} alt="" className="absolute inset-0 h-full w-full drop-shadow-[0_8px_18px_rgba(150,90,0,.35)]" />
      <div className="absolute inset-x-0 top-[46.5%] flex -translate-y-1/2 flex-col items-center">
        <span className="koban-amount num" style={{ fontSize: `${size}cqw` }}>{amount}</span>
        <span className="koban-cur" style={{ fontSize: "7cqw" }}>{currency}</span>
      </div>
      <span className="koban-sheen" aria-hidden />
    </div>
  );
}

/** The small koban mark used beside SHC amounts: a gold pill with stripes and the red seal. */
export function KobanIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 30" className={`inline-block h-[1.1em] w-[.6em] align-[-0.18em] ${className}`} aria-hidden>
      <rect x=".6" y=".6" width="14.8" height="28.8" rx="7.4" fill="#F5A300" />
      <rect x="1.6" y="1.6" width="12.8" height="26.8" rx="6.4" fill="#FFC72C" />
      <path d="M2.5 9.5h11M2 12.5h12M2 15.5h12M2 18.5h12M2.5 21.5h11" stroke="#F5B000" strokeWidth="1.1" />
      <rect x="5" y="4" width="6" height="6" rx="1" fill="#C3141B" />
      <circle cx="8" cy="25" r="1.8" fill="#D2231C" />
    </svg>
  );
}
