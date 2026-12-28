# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

PlayStation trophy hunters worldwide (PS3 / PS4 / PS5). They capture proof of their platinum trophies and want a place to show them off, get recognized by peers, and discover which games the community is completing. The site is English-only by deliberate choice for international reach.

Secondary audience: visitors deciding whether to join — they browse the gallery and Hall of Fame before creating an account.

## Product Purpose

A community showcase where players upload screenshots of their platinum trophies, the community votes on favorites, and the top platinums each month are celebrated in a Hall of Fame. Success = returning users who vote and compete month after month, not one-time visits.

## Positioning

The monthly cycle is the mechanism: votes reset into a fresh race each calendar month and the Hall of Fame crowns the winners, so there is a reason to come back every month. Spoiler protection (screenshots can blur story-revealing trophies) and duplicate detection (image hash per user) address this community's specific etiquette, not generic gallery features.

## Operating Context

Trophy culture: players screenshot the platinum toast / trophy list as proof, discuss rarity informally, and care about story spoilers. Screenshots are real captures (variable aspect ratios, often dark game UIs). Platform values in code and filters: PS3, PS4, PS5.

## Capabilities and Constraints

- Stack already decided by the codebase: Next.js 16 App Router, Tailwind v4 + shadcn/ui, Prisma + PostgreSQL (Neon), Cloudflare/B2-style S3 object storage for images, NextAuth v5 (credentials + Google OAuth with a username onboarding step; existing password accounts are not auto-linked by email).
- **Language: English only.** Spanish strings still exist in some components; they must be translated, and `html lang`/metadata must match. (Committed constraint, part of this work.)
- Comments are owner-only today; **third-party public comments are out of scope** (decided, not postponed).
- **Following is one-way and public** (added 2026-10): trophy hunters can follow each other from a profile, see follower/following lists, and get an in-app notice when someone starts following them.
- **The follow graph now shapes discovery** (added 2026-10): Explore has an "All trophy hunters / Following" source and the Hall of Fame has a "Global / My circle" scope, so following changes what you see without creating private bubbles. Signed-in visitors on Explore also get a **Discover trophy hunters** block: their **mutuals** plus **Hunters you may know** ranked from explicit signals (follows you, followed by hunters you follow, shared published `gameId` games, active-hunter fallback), never suggesting followed hunters or the viewer; profiles and follow lists mark two-way edges as **Mutual** (added 2026-12). Followers are also notified in-app when a hunter they follow publishes a platinum, with a per-user opt-out in `/settings` and a 24-hour batching window (one unread notice per hunter, later uploads become "N new platinums"). There is still no private-profile mode or block/mute — those are deliberately later iterations.
- **Hunter standings are monthly too** (added 2026-11): the Hall of Fame has a **Trophy hunters** board (`?board=hunters`) that ranks people by the monthly votes their published platinums earned, with the same Global / My circle scope and a "Your standing" card. It is computed live from the current month and only counts published plates, so it never rewrites a closed month or leaks a hidden plate.
- **Game identity comes from IGDB, with RAWG as fallback** (added 2026-12): the upload and edit forms autocomplete titles against IGDB first (server-only `IGDB_CLIENT_ID`/`IGDB_CLIENT_SECRET`, `/api/games/search`) and store `igdbId`; IGDB results show their cover thumbnail and the dropdown carries the attribution link. When IGDB is not configured or fails, RAWG answers as before and stores the legacy `gameId`; without either provider the field keeps its free-text fallback. Both ids never coexist: IGDB wins when present. A conservative backfill of existing RAWG-linked plates to IGDB is planned as a separate PR.
- **Game pages live at slug URLs with IGDB cover art** (added 2026-12): `/games/[game]` accepts IGDB slugs (`/games/hollow-knight`) for IGDB-linked plates and legacy numeric RAWG ids (`/games/[gameId]`) for older plates; invalid segments and games without published plates 404. IGDB metadata (slug, name, cover, backdrop, first release date) is cached locally in `IgdbGame` and refreshed lazily; a changed IGDB slug keeps redirecting old links via `IgdbSlugAlias` (301). IGDB pages show the 2:3 cover next to the title and a dimmed artwork backdrop behind the header, while the top-voted spoiler-safe plate screenshot stays the hero; JSON-LD gains cover/release date/platforms. The `/games` index groups by `igdbId` when present (else `gameId`), merges completely unlinked plates by exact case-insensitive name, and renders the IGDB poster over a blurred backdrop when available. IGDB-first search keeps RAWG attribution in the dropdown and the footer ("Game data provided by IGDB.com and RAWG"); the IGDB free API is for non-commercial use, so the free Commercial Partnership must be requested before enabling monetisation. RAWG artwork/descriptions/trailers remain unused.
- **Notifications can be pruned** (added 2026-10): a notice can be deleted individually and all **read** notices can be cleared at once. Unread notices stay, and the moderation queue at `/admin/reports` is never touched (notifications are just the bell's copy).
- **Passwords are strong by policy** (added 2026-10): registration and password changes require 15–128 characters with a lowercase, an uppercase, a number and a symbol. Settings shows a live checklist, match check and a show/hide toggle; the server enforces the same rules.
- **Profiles are tabbed** (added 2026-10): Gallery (default), Stats and About. About carries an optional 160-char bio, an optional PlayStation profile link (only `psnprofiles.com` / `playstation.com`, opened with `rel="nofollow"`), and the join month. The owner sees an "Edit profile" shortcut. Public profiles in the sitemap use a best-effort `lastModified` equal to the newest of account creation, handle change and latest published platinum upload (bio/avatar/PSN/votes have no timestamp and are not represented; no migration).
- **`/settings` manages identity and account** (added 2026-10): avatar upload with a square crop step (stored in B2 as `avatars/<userId>.avif`, rendered via `/api/avatars/[userId]`; legacy short ids work too; without an upload the avatar is deterministic initials + trophy art, never a stock photo), username change limited to **once every 12 months** with the old handle **reserved forever** (`/u/<old>` shows a noindex "this trophy hunter changed their handle" notice without revealing the new one, nobody else can take it, and in-app notifications are repointed to the new handle at rename time)
, bio and **one or more PSN profile links** picked by provider + nickname (PSNProfiles, PlayStation, PSNTrophyLeaders, PocketPSN, Exophase, TrueTrophies, PlayStationTrophies.org; one per provider, URLs built server-side; the old single `psnProfileUrl` is kept only as a fallback until saved), email **with verification status, a resend action and a verified change flow**, password change with a **security notice email**, and an informational plan card. **Billing is still not live**: nothing can be purchased, cancelled or refunded until Stripe is wired. Deleting an account is irreversible: plates and unreferenced stored images go away and frozen monthly rows stop linking to them.
- **Accounts can recover and verify** (added 2026-11): `/forgot-password` always answers generically and `/reset-password?token` uses a single-use SHA-256 token (60 min) that also proves email ownership. `/verify-email` consumes a 24 h token with a **POST button** (so mail scanners cannot burn it), and unverified accounts can browse and use Settings but **cannot upload, vote or follow** until confirmed. Registration sends the link best-effort and can resend from Settings/Upload. Signup rejects **disposable email domains** from the CC0 `disposable-email-domains` snapshot (subdomain/punycode aware, with an allowlist), refreshed by a weekly PR. Emails use Resend or Brevo SMTP in production once a sending domain is configured, and console/Ethereal locally until then. Confirming the email fires a one-shot confetti celebration, and the account utility pages render without the site header/footer, with an illustration and microcopy specific to the flow. Changing or resetting the password bumps `User.sessionVersion`, so every JWT issued before it is rejected on its next request; the tab that made the change signs out and must sign in again. Changing the email requires the current password and a 30-minute single-use link sent to the **new** address; the old address is warned when the change is requested and when it completes, the account keeps its old email until confirmation, and confirming it revokes every session. `pnpm audit:emails` reports existing accounts on disposable domains as a local CSV (no UI, output gitignored).
- **Avatars are screened by the same AI** (added 2026-10) using an avatar-specific prompt. `UNSAFE` is always rejected; a `REVIEW` verdict or a classifier outage keeps the upload but warns the owner (fail-open decision). Bios are plain text: `< >` and `javascript:` are rejected on write and legacy values are sanitized on read. Profiles also show a **Follows you** badge and a **Share** action (native share sheet or copied link).
- Closed months are snapshotted into `MonthlyResult` when the next month's first vote lands (or via `pnpm snapshots`), and surface in **Explore** as the monthly race panel (this-month totals, countdown, current or last-closed podium). The home is an **evergreen showcase** (all-time most-voted) and never names a month. The Hall of Fame page ranks the current month live and keeps a public **archive** at `/hall-of-fame/[period]` for closed months with frozen snapshots (global plate standings only; spoiler-protected plates stay covered, removed plates are skipped while frozen ranks are preserved).
- **Year-in-review recaps are public and live** (added 2026-12): every trophy hunter has a shareable `/u/<username>/recap/<year>` page (2006 through the current Europe/Madrid year) computed on demand from existing data — no migration, no stored aggregates. It counts only `PUBLISHED` platinums for everyone (including the owner), assigns platinums to the year of their `platinumDate` on the Madrid calendar, counts votes received from `Vote.period` rows of that year (older plates that kept collecting votes count and can be the top plate of the year), and lists frozen podium finishes from `MonthlyResult` matched by the current handle or reserved old handles via `UsernameHistory`. Years without public activity 404; closed years with at least one platinum are indexable, while the open current year and vote/podium-only years stay `noindex`. The profile Stats tab links to the newest recap year with one light query, and the sitemap lists the same indexable closed-year recaps (`getPublicRecapEntries`) with their newest plate date as `lastModified`.
- **Two-factor authentication (TOTP)** (added 2026-11): optional for regular users and **required for MODERATOR/ADMIN**. The secret is stored AES-256-GCM encrypted with a dedicated `TOTP_ENCRYPTION_KEY`; enabling or disabling the factor bumps `sessionVersion` and closes existing sessions. Login asks for a 6-digit authenticator code (or one of 10 one-time recovery codes) after the password, without creating a session before the second factor. OAuth providers must not bypass TOTP once they are wired.
- Product is local-only, not launched; deployment target is Vercel ("Fase 2").
- Known pending constraints recorded in BACKLOG.md: Stripe billing and production email ops.

## Brand Commitments

- Name: **Platinum Showcase** (repo typo "plantinum" is not part of the brand).
- `docs/blueprint.md` style guide is an early draft and **not binding**; the incumbent look (dark PlayStation-adjacent navy, blue primary, Inter/Outfit) is the current visual truth and is itself revisable.
- No PlayStation-owned logos or trademarks may be reproduced as if official; it is a fan community product.

## Evidence on Hand

- Real seed content exists only in the local database (`dev.db` / Neon dev data) for development.
- **No launched user base, no testimonials, no usage counts, no press, no case studies exist. Future design and copy must never fabricate them.**
- Feature truth source: `docs/blueprint.md` (features section), `prisma/schema.prisma`, `BACKLOG.md`.

## Product Principles

1. The trophy screenshot is the hero; the interface frames it and never competes with it.
2. Every month is a fresh race — celebrate the cycle, give a reason to return.
3. Community etiquette is a feature: spoilers stay protected, duplicates stay caught.
4. Claims stay honest: no invented social proof until real users exist.
5. Fast to browse, fast to post: capturing the moment is as important as viewing it.
