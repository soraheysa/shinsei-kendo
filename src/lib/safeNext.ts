/** Only allow same-site relative paths after sign-in (no open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/d/shinsei"): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}
