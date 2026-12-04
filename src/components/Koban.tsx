/**
 * Koban (小判), the oval gold coin, as the face of SHC (Sò, 2026-12-04). Hammered gold with the horizontal
 * tagane-me strokes, a kiri crest stamped top and bottom, the amount in ink at the centre, and the club's red seal.
 * `Koban` is the large wallet coin; `KobanIcon` is the inline mark for SHC amounts.
 */
import { useId } from "react";

export function Koban({ amount, currency = "SHC", className = "" }: { amount: string; currency?: string; className?: string }) {
  const id = useId().replace(/:/g, "");
  const digits = amount.length;
  const size = digits <= 3 ? 46 : digits <= 5 ? 40 : digits <= 7 ? 32 : 26;
  return (
    <div className={`koban relative inline-block ${className}`} role="img" aria-label={`${amount} ${currency}`}>
      <svg viewBox="0 0 200 300" className="block h-full w-full drop-shadow-[0_8px_18px_rgba(120,80,10,.35)]">
        <defs>
          <radialGradient id={`g${id}`} cx="35%" cy="28%" r="85%">
            <stop offset="0" stopColor="#fff3c4" />
            <stop offset=".28" stopColor="#f2cf6b" />
            <stop offset=".62" stopColor="#c9962e" />
            <stop offset="1" stopColor="#7d5714" />
          </radialGradient>
          <linearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff1b8" />
            <stop offset=".5" stopColor="#b8862a" />
            <stop offset="1" stopColor="#5e3f0b" />
          </linearGradient>
          <clipPath id={`c${id}`}><ellipse cx="100" cy="150" rx="88" ry="138" /></clipPath>
          <pattern id={`h${id}`} width="200" height="7" patternUnits="userSpaceOnUse">
            <path d="M0 3.5 Q50 2 100 3.5 T200 3.5" stroke="#8a5f17" strokeOpacity=".28" strokeWidth="1.1" fill="none" />
            <path d="M0 5 Q50 6 100 5 T200 5" stroke="#fff4cf" strokeOpacity=".22" strokeWidth=".8" fill="none" />
          </pattern>
        </defs>
        {/* rim and face */}
        <ellipse cx="100" cy="150" rx="96" ry="146" fill={`url(#r${id})`} />
        <ellipse cx="100" cy="150" rx="88" ry="138" fill={`url(#g${id})`} />
        {/* tagane-me: hammered horizontal strokes */}
        <rect x="0" y="0" width="200" height="300" fill={`url(#h${id})`} clipPath={`url(#c${id})`} />
        {/* stamped kiri (paulownia) crests, top and bottom */}
        {[44, 256].map((cy) => (
          <g key={cy} transform={`translate(100 ${cy})`} opacity=".85">
            <rect x="-17" y="-15" width="34" height="30" rx="5" fill="#d9ab45" stroke="#7d5714" strokeWidth="1.4" />
            <path d="M0 -9 v14 M-7 -6 v11 M7 -6 v11" stroke="#7d5714" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M-11 7 Q0 1 11 7" stroke="#7d5714" strokeWidth="1.6" fill="none" />
          </g>
        ))}
        {/* ink inscription */}
        <text x="100" y="95" textAnchor="middle" fontSize="20" fontWeight="700" fill="#3a2406" fillOpacity=".75" style={{ fontFamily: '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif' }}>新生</text>
        <text x="100" y={158 + size * 0.18} textAnchor="middle" fontSize={size} fontWeight="800" fill="#2a1804" className="num" style={{ letterSpacing: "-.02em" }}>{amount}</text>
        <text x="100" y="192" textAnchor="middle" fontSize="15" fontWeight="700" fill="#3a2406" fillOpacity=".8" style={{ letterSpacing: ".3em" }}>{currency}</text>
        {/* club seal */}
        <g transform="translate(138 214) rotate(-8)">
          <rect x="-15" y="-15" width="30" height="30" rx="4" fill="#B52025" />
          <rect x="-12" y="-12" width="24" height="24" rx="2.5" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="1.2" />
          <text x="0" y="6" textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff" style={{ fontFamily: '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif' }}>新</text>
        </g>
      </svg>
      <span className="koban-sheen" aria-hidden />
    </div>
  );
}

/** The small koban mark used beside SHC amounts. */
export function KobanIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 28" className={`inline-block h-[1.05em] w-[.75em] align-[-0.15em] ${className}`} aria-hidden>
      <ellipse cx="10" cy="14" rx="9.4" ry="13.4" fill="#8a5f17" />
      <ellipse cx="10" cy="14" rx="8.2" ry="12.2" fill="#e8bc52" />
      <path d="M3.5 9h13M2.8 12h14.4M2.8 15h14.4M2.8 18h14.4M3.5 21h13" stroke="#a87a22" strokeOpacity=".55" strokeWidth=".8" />
      <ellipse cx="7" cy="8" rx="2.4" ry="3.6" fill="#fff6d0" opacity=".55" />
    </svg>
  );
}
