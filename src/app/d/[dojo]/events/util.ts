import type { ClubEvent } from "@/lib/eventsData";

export const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const dateRange = (e: Pick<ClubEvent, "startsOn" | "endsOn">) =>
  !e.startsOn ? "Dates: vote open" : !e.endsOn || e.endsOn === e.startsOn ? dayLabel(e.startsOn) : `${dayLabel(e.startsOn)} – ${dayLabel(e.endsOn)}`;
