"use client";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GuildPlate, type PlateData } from "./GuildPlate";

/**
 * Hovering a name shows that member's guild plate (Sò, 2026-12-04). Mouse only: on a phone a tap opens the
 * profile, which leads with the plate. The card is portalled to <body> so table scrolling never clips it.
 */
export function PlateHover({ plate, children }: { plate: PlateData; children: React.ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const up = r.bottom + 300 > window.innerHeight && r.top > 300;
      setPos({ x: Math.min(Math.max(8, r.left), window.innerWidth - 220), y: up ? r.top - 8 : r.bottom + 8, up });
    }, 250);
  };
  const hide = () => { if (timer.current) clearTimeout(timer.current); setPos(null); };
  return (
    <span onPointerEnter={show} onPointerLeave={hide}>
      {children}
      {pos && typeof document !== "undefined" && createPortal(
        <div role="tooltip" className="pointer-events-none fixed z-50 w-[210px]" style={{ left: pos.x, top: pos.y, transform: pos.up ? "translateY(-100%)" : undefined }}>
          <GuildPlate p={plate} size="sm" />
        </div>,
        document.body,
      )}
    </span>
  );
}
