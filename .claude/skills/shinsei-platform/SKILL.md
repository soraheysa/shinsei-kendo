---
name: shinsei-platform
description: Shinsei app-wide plumbing - access levels and can() perms, auth, Inbox and push notifications, member Home, nav and Admin Panel layout, Terms & Charter, PWA/speed rules, brand tokens, deployment ids. Use when touching auth, middleware, layout/nav, notifications, sw.js, performance, styling or Vercel/Supabase setup.
---

# Platform: access, auth, notifications, UI shell, deploy

## Access levels

- L1 owner, L2 admin, L3 board (EMB / BoA / BoT seats head, deputy, member, EMB CFO), L4 shiaisha
  (bogu: challenge + bet), L5 non-shiaisha (bet only).
- `can()` perms (`lib/data.ts`): manage, approve_members, grant_shc, adjust_elo, propose_elo, discipline, grade.
- Grades are set only by BoT+; self-declared 2 kyu+ counts as no grade until verified. Per-member Recorder flag.

## Auth

Email + password only (magic link refused in middleware), reset email kept, temporary passwords force
`/account/password`. Orphan auth accounts are released (`lib/orphanLogin.ts`).

## Inbox and push (SQL 34, `lib/push.ts`, `components/PushToggle.tsx`)

- Every Inbox note is saved with `notify(svc, rows)`; NEVER insert into notifications directly. It also
  web-pushes to the member's devices (sent after the response).
- Members turn push on per device on Inbox or My profile; iPhone needs the Home Screen app. sw.js handles
  push + click. VAPID keys are Vercel env vars (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`).
- Approve/Deny in Inbox uses `?ref=kind:id` links (memory `shinsei-inbox-decisions`).

## Member Home (`d/[dojo]/page.tsx`, Sò 2026-12-16)

Today to-do (practice check-in, gacha, special training, challenges to answer) + swipe card of what is left
(`components/TodoCarousel`, check-in > gacha > rest), Take quest buttons, upcoming/ongoing events, my + new
quests, betting board. Non-members get the public top 3. Full Ladder at `ladder/`.

## Nav and Admin Panel

- Desktop nav = `nav` array in `d/[dojo]/layout.tsx`; phone tab bar + menu (`components/MobileNav`).
- Admin Panel has a section jump bar. Membership page = Add member + Approve members side by side, then one
  member list (access editor folds open per row). Semesters & Season Reset is one section.

## Terms & Charter (`lib/charter.ts`, page `terms/`, public)

Part 1 app terms (approved by Sò), Part 2 = full Club Charter v2.0 (adopted 14 May 2026). Linked from footer,
More menu, join consent. Live text edited by owner/admin at admin/terms (rules.terms, no SQL, live preview);
blank = built-in copy.

## Speed and PWA (Sò 2026-12-16)

- `d/[dojo]/loading.tsx` shows a skeleton + top bar the instant a link is tapped; keep it.
- Use `<Link>` for internal pages, never `<a>` (full reload).
- Middleware and loadDojo read the user with `auth.getClaims()` (local JWT check), not `getUser()`; a
  must_change_password token is confirmed with getUser. `staleTimes.dynamic = 30` in next.config.
- `public/sw.js` caches only `/_next/static`, `/brand`, `/icons`; bump `VERSION` to purge.
- Fixed overlays must sit above z-30 (phone tab bar).
- Pull to refresh (`components/PullToRefresh.tsx`) runs only in the installed app, at scroll top, never from
  fixed layers, open dialogs, `data-no-pull` elements or `shiai/live`; it calls `router.refresh()`.

## Brand

Gradient amber `#F2AF43` → orange `#EA4607`, stamp red `#B52025`. Tokens in `src/app/globals.css`
(`--brand`, `--brand-amber`, `--shu`, `--ai`). SVGs in `public/brand/`. Figma "Main hub"
`758qn6o8rAii1B2ttrpkKn`; SHC koban file `kx8UUI3IwMZSpBUQf8pq30` (read/export only). figma.com asset URLs
are blocked from the cloud container (use the Figma connector). PWA icons: `node scripts/gen-icons.mjs "$PWD"`.

## Deployment

- Vercel team `team_0Cd3el8RD9iKVsmLjBr3zZIc`, project `prj_rtgxbS1WWIjj2wnns3mUDbpbOndR`, production =
  `main`, https://shinsei-challengers.vercel.app, functions region hnd1.
- Supabase project `kvjdiykdtulfyjwtqsim` (ap-northeast-1). Default mailer only reaches team members;
  custom SMTP needed for bulk mail.

## Deeper sources

- `docs/ARCHITECTURE.md` sections 7d, 7f
- Memory: `shinsei-access-levels`, `shinsei-deployment`, `shinsei-pwa-mobile`, `shinsei-inbox-decisions`,
  `shinsei-guild-plates`, `shinsei-brand`, `shinsei-home-dashboard`, `shinsei-site-copy`
