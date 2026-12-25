---
name: Platinum Showcase
description: The Console Browse Screen — a white graph-paper field lit by PlayStation duotone, where black chrome, magenta selection, and green live numbers run a monthly race.
colors:
  paper: "hsl(0 0% 99%)"
  cloud: "hsl(210 60% 98%)"
  frost: "hsl(210 60% 99%)"
  ink: "hsl(212 38% 16%)"
  ink-void: "hsl(0 0% 10%)"
  ink-secondary: "hsl(211 22% 36%)"
  ink-deep: "hsl(211 40% 20%)"
  sky-white: "hsl(0 0% 98%)"
  ps-pink: "hsl(322 100% 44%)"
  ps-green: "hsl(147 100% 32%)"
  live: "hsl(147 100% 24%)"
  ice: "hsl(322 100% 52%)"
  ice-soft: "hsl(322 90% 82%)"
  bloom-glow: "hsl(322 100% 65%)"
  grid-line: "hsl(210 18% 70%)"
  ink-shadow: "hsl(207 60% 28%)"
  cloud-mat: "hsl(206 45% 94%)"
  haze: "hsl(205 48% 91%)"
  ice-mist: "hsl(203 72% 88%)"
  hairline: "hsl(206 30% 82%)"
  cloud-edge: "hsl(207 36% 84%)"
  scrollbar-ink: "hsl(207 30% 58%)"
  scrollbar-ink-deep: "hsl(207 32% 44%)"
  alert-red: "hsl(4 100% 45%)"
  dusk-amber: "hsl(38 88% 42%)"
  dusk-amber-bright: "hsl(38 88% 45%)"
  warning: "hsl(38 92% 50%)"
  warning-foreground: "hsl(32 95% 38%)"
  warning-ink: "hsl(26 83% 14%)"
  sunrise-cream: "hsl(44 92% 90%)"
  champion-ink: "hsl(30 72% 32%)"
  runner-silver: "hsl(211 30% 55%)"
  ember-bronze: "hsl(24 55% 45%)"
  ember-ink: "hsl(24 60% 34%)"
  chart-1: "hsl(203 72% 44%)"
  chart-2: "hsl(28 88% 52%)"
  chart-3: "hsl(168 44% 38%)"
  chart-4: "hsl(44 88% 52%)"
  chart-5: "hsl(248 36% 58%)"
  glow-pink: "hsl(322 100% 44% / 0.06)"
  glow-green: "hsl(147 100% 32% / 0.05)"
  selection-wash: "hsl(322 100% 44% / 0.22)"
  night-ground: "hsl(212 38% 10%)"
  night-panel: "hsl(212 34% 13%)"
  night-veil: "hsl(212 30% 18%)"
  night-edge: "hsl(212 25% 26%)"
  night-muted: "hsl(211 22% 70%)"
  night-live: "hsl(147 70% 55%)"
  night-ice: "hsl(322 100% 58%)"
typography:
  display:
    fontFamily: "Mulish, sans-serif"
    fontSize: "2.25rem → 3.75rem (text-4xl md:text-6xl)"
    fontWeight: 300
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Mulish, sans-serif"
    fontSize: "2.25rem → 3rem (text-4xl md:text-5xl)"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  subhead:
    fontFamily: "Mulish, sans-serif"
    fontSize: "1.5rem → 2.25rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Mulish, sans-serif"
    fontSize: "1rem → 1.5rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Mulish, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  small:
    fontFamily: "Mulish, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  nav:
    fontFamily: "Mulish, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1
  label:
    fontFamily: "Mulish, sans-serif"
    fontSize: "0.75rem → 0.875rem"
    fontWeight: 600
    lineHeight: 1.4
  micro-caps:
    fontFamily: "Mulish, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "0.22em"
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  chip: "10px"
  xl: "14px"
  panel: "16px"
  pill: "9999px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  row-gap: "20px"
  section: "64px"
components:
  button-primary:
    backgroundColor: "{colors.ink-void}"
    textColor: "{colors.sky-white}"
    rounded: "{rounded.pill}"
    height: "40px"
    padding: "0 20px"
  button-primary-hover:
    backgroundColor: "{colors.ink-void}"
  button-outline:
    backgroundColor: "hsl(0 0% 100% / 0.65)"
    textColor: "{colors.ink-deep}"
    rounded: "{rounded.pill}"
    height: "40px"
    padding: "0 20px"
  button-secondary:
    backgroundColor: "hsl(0 0% 100% / 0.85)"
    textColor: "{colors.ink-deep}"
    rounded: "{rounded.pill}"
    height: "40px"
    padding: "0 20px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-deep}"
    rounded: "{rounded.pill}"
    height: "40px"
  button-destructive:
    backgroundColor: "{colors.alert-red}"
    textColor: "{colors.sky-white}"
    rounded: "{rounded.pill}"
    height: "40px"
    padding: "0 20px"
  chip-rank:
    backgroundColor: "hsl(0 0% 100% / 0.85)"
    textColor: "{colors.ink-void}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
  chip-platform:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.chip}"
    padding: "2px 10px"
  card-panel:
    backgroundColor: "hsl(210 60% 99% / 0.92)"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
  panel-chrome:
    backgroundColor: "hsl(210 60% 99% / 0.74)"
    rounded: "{rounded.panel}"
  plate-tile:
    backgroundColor: "{colors.cloud-mat}"
    rounded: "{rounded.xl}"
    width: "256px → 288px"
  nav-pill-active:
    backgroundColor: "hsl(0 0% 100% / 0.85)"
    textColor: "{colors.ink-void}"
    rounded: "{rounded.pill}"
    height: "40px"
    padding: "0 16px"
---

# Design System: Platinum Showcase

## Overview

**Creative North Star: "The Console Browse Screen"**

The site is the community's own console browse screen: a white graph-paper field you scroll across, frosted system panels for chrome, and plates that bloom when selection rests on them. It refuses the dark-gallery hero completely — the world is bright, quiet paper, and the trophy screenshots carry all the visual weight. Its energy comes from a PlayStation duotone: square-magenta marks every selection, triangle-green marks everything alive (votes, countdowns), and the chrome itself is ink-black. The race clock lives in the data (days-left copy), not in the sky.

Materials are the identity. Two frosts — a 74% translucent `.panel` for chrome (header, footer, section shells) and a 92% `.panel-solid` for content you read (month strip, cards) — sit over a full-bleed console field — flat white paper (`hsl(0 0% 99%)`) with a graph grid (`--grid-line` 1px lines on a 30px lattice) that a CSS mask fades out by ~42vh, lit by two whisper-soft duotone glows: magenta `hsl(322 100% 44% / 0.06)` top-left, green `hsl(147 100% 32% / 0.05)` bottom-right. Ink text on paper replaces the old dark chrome entirely. Selection has exactly one language: the bloom — a 3px `hsl(322 100% 65% / 0.8)` magenta ring plus an ink-tinted lift shadow, with the tile rising 10px at 1.04 scale — and unlike a hover-only system, a browse screen always holds a resting selection, moved by arrow keys.

**Key Characteristics:**
- Light world: cloud grounds (`hsl(210 60% 98%)`), ink text (`hsl(212 38% 16%)`), frost panels; no dark chrome anywhere.
- The field never changes with the calendar: it is one fixed paper-and-grid world; `src/lib/race.ts` supplies only `daysLeft` and `monthLabel` for copy.
- One selection language: the bloom (`--bloom`), shared by hover, focus-visible, and the resting `[data-selected]` plate.
- Mulish is the only family; `--font-headline` aliases `--font-body`. The voice is weight and tracking, not a second face.
- Tracked micro-caps (11px, 0.22em) survive only as data labels — month name, PLATFORM, rank/status, countdown, footer column heads — never as kickers above headings.
- All real motion is action-triggered, once-only, or scroll-borne: a console-boot intro that plays one time (with the stats strip's vote count ticking up), bloom-on-select, and a uniform 500ms card mount fade with deliberately no per-card stagger. Below the hero, the home is a sticky card deck (`.stack-deck`/`.stack-card`): each card pins 2.5rem below the previous (1.5rem on mobile) (pure CSS `position: sticky` + `--stack-i`) and the next lands on top like a dealt hand — the stack is the scroll animation, so there are no JS reveals. The home race row drifts as a seamless 50s marquee that pauses for hover/focus/off-screen and stops permanently when the visitor takes control (keyboard, wheel); touch only borrows the controls — the drift pauses under the finger and resumes a beat after it lifts, so the showcase keeps moving on a phone. Reduced-motion and automated captures (`?motion=off`) get the static, scrollable row. The field itself is static.
- English-only, honest numbers, and never a PlayStation logo or glyph — line marks are generic (Lucide) or self-drawn (`PlatinumTrophyIcon`).

## Colors

The palette is paper-derived: white and frost neutrals as ground, near-black ink for text and action, PlayStation square-magenta for selection, PlayStation triangle-green for live numbers, and a warm amber/ember family reserved for podium metal.

### Primary
- **Ink Black** (`hsl(0 0% 10%)`, `--primary`): CTA fills (Upload, Sign In, Submit), links, active nav-pill text, rank-chip digits, the submit-platinum dashed slot, text caret. The working black of the interface, echoing the PS1 shell.
- **Square Magenta** (`hsl(322 100% 44%`, `--ps-pink` / `--ring`): the selection signal everywhere — focus outline (2px + 2px offset), text-selection tint (0.22), button focus ring, the resting-selection halo. Never a decorative fill.
- **Bloom Glow** (`hsl(322 100% 65%)` at 0.8): the 3px halo ring inside `--bloom`. It only ever means "this plate is the one you're on".
- **Sky White** (`hsl(0 0% 98%)`, `--primary-foreground`): text on ink-black fills.

### Secondary
- **Dusk Amber** (`hsl(38 88% 42%)` and bright sibling `hsl(38 88% 45%)`): the crown family — Hall of Fame award icon, champion ring (0.65 alpha) and avatar border (0.8 alpha). Chrome gold exists only at the podium; the race clock's amber lives in the field itself, not on surfaces. States that need amber but are not the podium wear the separate **Warning** family (`--warning` `hsl(38 92% 50%)`, readable step `--warning-foreground` `hsl(32 95% 38%)`, ink `--warning-ink` `hsl(26 83% 14%)` for text on the solid fill): toasts (`warning` variant), unsaved-changes and unverified-email notes, low recovery-code counts and AI `REVIEW` chips. Night lifts `--warning`/`--warning-foreground` to `hsl(43 96% 56%)`; `--warning-ink` is fixed because it always sits on the solid amber fill.
- **Circle Red** (`hsl(4 100% 45%)`, `--destructive`): the vote heart and destructive actions only. Nothing else wears red. The vote control reads `--vote-red` (the same hue, one step brighter on the Night Console so it clears AA on navy).
- **Triangle Green** (`hsl(147 100% 32%)`, `--ps-green` / `.text-live`): only live counts and states — vote totals, "polls close in…", podium vote figures. Green means "this number is moving". Small text uses the darker `--live` step (`hsl(147 100% 24%)`) to clear WCAG AA on paper; Night keeps the luminous `hsl(147 70% 55%)` pair.

### Tertiary (podium metals)
- **Sunrise Gold family** (`hsl(44 92% 90%)` ground at 0.8, `hsl(30 72% 32%)` / `hsl(30 72% 30%)` ink): 1st place. Champion is the only rank wearing `--champion-aura` (`shadow-champion`).
- **Console Silver** (`hsl(211 30% 55%)` ring at 0.5, `hsl(211 45% 32%)` ink, cloud-mat ground): 2nd place.
- **Ember Bronze** (`hsl(24 55% 45%)` ring at 0.5, `hsl(24 60% 34%)` ink, `hsl(28 65% 93%)` ground): 3rd place.

### Neutral
- **Cloud** (`hsl(210 60% 98%)`, `--background`): the declared ground; in practice the body is transparent over the graph-paper field, and `--background` fills dialogs/sheets.
- **Frost** (`hsl(210 60% 99%)`): material alpha, never a flat fill — 0.74 (`.panel` chrome) and 0.92 (`.panel-solid` content), both `blur(18px) saturate(1.3)`.
- **Ink** (`hsl(212 38% 16%)`, `--foreground`): all primary text; also the modal scrim at 0.55 with a light backdrop blur, and the spoiler veil at 0.86.
- **Ink Secondary** (`hsl(211 22% 36%)`, `--muted-foreground`): secondary text and the `.field-mark` color.
- **Deep Ink** (`hsl(211 40% 20%)`, `--secondary-foreground`): text on frost-filled buttons and pills.
- **Cloud Mat** (`hsl(206 45% 94%)`, podium fills): the letterbox mat behind contained screenshots and 2nd-place ground.
- **Haze** (`hsl(205 48% 91%)`, `--secondary`) and **Ice Mist** (`hsl(203 72% 88%)`, `--accent`): quiet fills for chips/selected-list states.
- **Hairline** (`hsl(206 30% 82%)`, `--border` / `--input`): default 1px border and dashed-slot fallbacks.
- **Cloud Edge** (`hsl(207 36% 84%)`): the `.panel-solid` border — the frost sheet's own seam.
- **Scrollbar Ink** (`hsl(207 30% 58%)`, hover `hsl(207 32% 44%)`): browser chrome stays in-world (thin, transparent track, 10px radius thumb).
- **Ink Shadow** (`hsl(207 60% 28%)`): the only drop-shadow tint in the world — `--lift` at 0.4, `--bloom`'s drop at 0.45, panel drop in `hsl(209 60% 22%)` at 0.4. Shadows here are blue-inked, never black.

### Race Phase Fields (`src/lib/race.ts`)
- **Glow Pink** (`hsl(322 100% 44% / 0.06)`): the fixed top-left wash of the field — the square's light, never a fill.
- **Glow Green** (`hsl(147 100% 32% / 0.05)`): the fixed bottom-right wash — the triangle's light.
- The field is phase-independent: the race clock reaches the copy (days-left line), not the sky. `viewport.themeColor` is `#ffffff`.

### Named Rules
**The Duotone Discipline Rule.** Magenta only ever means selection; green only ever means a live count or state. A third saturated accent is never introduced, and neither color is ever used as a decorative fill.

**The Night Console.** The same world after lights-out, switched by a header button that cycles light -> dark -> system (next-themes, class on `<html>`, default system). It is not a second design: every token flips to its night twin — ground `hsl(212 38% 10%)` (`night-ground`), dark frost `hsl(212 34% 13%)` (`night-panel`), veils `hsl(212 30% 18%)`, edges `hsl(212 25% 26%)`, muted text `hsl(211 22% 70%)` — and the chrome inverts (CTAs become sky-white with ink text via the swapped `--primary` pair). The duotone holds its meaning: magenta still selects (`--ice` lifts to `hsl(322 100% 58%)`), green still lives and brightens to `hsl(147 70% 55%)` to keep its contrast on the dark ground. Pills that sit on screenshots (rank chips) stay physically white in both themes (`.photo-chip`: white 0.85 ground, ink-void text). The switch itself is a beat, not a repaint: the arriving theme grows out of the button that was pressed as a soft-edged circle (`--ease-reveal`, 560ms) over a snapshot of the world being left — View Transitions API, origin in percentages, scoped by `data-theme-vt` (`::view-transition-new(root)` masked by a `radial-gradient` whose edge/feather are registered custom properties). A cycle step that lands on the same resolved theme (dark → system on a dark OS) has no pixel to reveal, so only the glyph turns; `prefers-reduced-motion` and `?motion=off` skip the reveal (reduced-motion also stills the glyph).
**The No-Marks Rule.** No PlayStation logos, glyphs, or trademarked shapes are ever reproduced. Marks are generic line icons or the self-drawn `PlatinumTrophyIcon`. It is a fan community product and says so plainly.
**The One Selection Rule.** Hover, focus, and resting selection all render the identical `--bloom` treatment. If a screen shows two blooms, one is wrong — the active (hovered/focused) plate always wins: while the pointer or keyboard works inside the row, the resting `[data-selected]` plate steps back to its `--lift` so only the active one blooms.

## Typography

**Display/Body Font:** Mulish (weights 300/400/600/700/800), the single family — `--font-headline` is an alias of `--font-body` in the theme layer.
**Label/Mono Font:** none distinct; Mulish with `tabular-nums` (`.tabular`) for every count.

**Character:** the browse screen's voice is weight and tracking, not typefaces. A light 300 hero sounds like a console welcome; 700s run the pages; 11px/0.22em micro-caps read as system data labels.

### Hierarchy
- **Display** (300, 2.25→3.75rem, leading 1.08, tracking tight): the home hero line only ("Show your platinum to the world."), inside an overflow-masked block for the boot reveal.
- **Headline** (700, 2.25→3rem, tracking tight): page titles (Explore, Hall of Fame), text-balance.
- **Subhead** (700, 1.5→2.25rem): section titles inside frost shells (Latest platinums, CTA, podium ranks, Rest of the Top 10).
- **Title** (600, 1→1.5rem): game names on cards, detail-panel headings.
- **Body** (400, 1rem, 1.6) / **Small** (400/600, 0.875rem): descriptions, card meta.
- **Nav** (600, 15px): header pills, `rounded-full px-4 h-10`.
- **Label / micro-caps** (600–700, 11px–12px): `.field-mark` is 11px / 700 / 0.22em / uppercase / `hsl(211 22% 36%)`; badges and rank chips are 12px bold.

### Named Rules
**The One Family Rule.** Mulish only. A second face is never introduced for "display" effect.
**The Tracked Caps Are Data Rule.** Letter-spaced uppercase exists only as data labels: month name, PLATFORM/Achieved-on keys, rank chips' context, countdown line, spoiler status, footer column heads, keyboard hint. Never a kicker above a heading.
**The Vote Is a Number Rule.** Every count (votes, plates, days left, rank) renders with `tabular-nums`; numbers must not jitter as they tick.

## Layout

- Container: full width, `max-width: 1400px` (`--container-2xl`), `padding-inline: 1rem` (`2rem` from `sm`), shared by the header and every body section so their left edges line up.
- Home first viewport: `min-height: calc(100dvh - 4rem)`; a community-stats strip floats at top (all-time plates · votes · trophy hunters — never a month), centered title/subtitle block, the race row as the hero, and the hint micro-caps beneath it from `sm` up (touch screens get no keyboard hint). The field is the page; the race row is the hero. The home is an **evergreen showcase**: the row drifts through the community's all-time most-voted, spoiler-free plates (real votes from every month, their chip reading `★ N` instead of a rank) and never names a month. The live monthly competition — this-month totals, the countdown and the current (or last-closed) podium — lives in Explore, so the home never says "no votes in {month}". Spoiler-protected plates never occupy the row (locked tiles are a tease on a browse screen). A ghosted **trophy skyline** (`.hero-skyline`, `HeroTrophySkyline`) stands behind the row: one 2000px brand render anchored to the row's baseline, `object-fit: contain` and `mask-image` dissolving it upward, at 9% `multiply` on the paper field (6% `screen` with extra contrast on the night ground) and cropped to `cover` under `sm`; it is decorative (`aria-hidden`, `pointer-events: none`), boots in with the intro (`.hm-skyline` at the head of the GSAP timeline), and its art is swapped without touching the component — drop the render at `design/source/trophies/hero-group.{png,jpg,webp}` and run `pnpm brand` (a committed vector placeholder stands in until then).
- Race row: `.race-row` (`px-8 sm:px-24 pb-16 pt-6`) hosting a `.race-track` flex of 256px plates (288px at `sm`, 20px `mr-5` gutters), duplicated once for the seamless 50s marquee; both edges dissolve into the field through an alpha mask (transparent -> solid at 4%/96%), and no scrollbar ever shows (`scrollbar-width: none`) — the row stays wheel/arrow scrollable, while touch only pauses the drift and resumes it shortly after the finger lifts; the duplicate set is `aria-hidden`, untabbable, and `display:none` once static. Auto-play: `overflow-x-hidden`; after take-over (`data-static`, from wheel/keys or `?motion=off`): `overflow-x-auto` + `snap-x snap-proximity` (duplicates hidden). The submit-plate slot always ends each half. Spoiler-protected plates never occupy the home row.
- Below the hero, the home closes with a `.stack-deck` of two `.stack-card` frost shells — the explainer (with its all-time stats panel) and the community's all-time "Most loved plates" top-3 with links: each sticky card `position: sticky` at `top: calc(--stack-top + --stack-i * --stack-paso)` with `--stack-paso: 2.5rem` (1.5rem on mobile), `gap: 8rem` (4.5rem on mobile) and deck bottom padding for real travel, a one-screen `max-height` cap + `overflow: hidden` so the cascade can never bury content, a solid top border, and `--card` shadow, so the next card deals over the previous as you scroll; each card also carries a numbered tab (`data-tab` 01/02, rendered from `::before`) in the exposed top band, and the explainer's all-time stats sit in a compact one-row panel. The latest-platinums masonry and the submit CTA are plain sections outside the deck (`#latest`, `#cta`) so the stack never covers them; the CTA panel is a two-column shell — the self-drawn brand cup (`PlatinumMarkIcon`) floating with two `Sparkles` on the left, the copy and the `Submit a platinum` button on the right — the cup and the button's trophy get a slow `cta-float`/`cta-twinkle` that `prefers-reduced-motion` turns off. Other below-fold pages keep frost shells (`panel` / `panel-solid`, `rounded-2xl`, p-6 → p-10) with `scroll-mt-24` anchors; vertical rhythm in Tailwind steps (gap-6/gap-8, pb-16/pb-20, `section` = 64px).
- Gallery: CSS multi-columns masonry — Explore caps at 3 (1 / 2 sm / 3 lg), the profile adapts 1–4 by plate count (its Grid/List toggle and infinite scroll live in the filter shell), gap 24px, cards keep their natural aspect ratio; the home's **Latest platinums** caps at a balanced dozen (12) and closes with a centered `See more in Gallery` link to Explore.
- Featured prism wall: Explore's **Featured plates** strip uses `PrismGallerySection` (`src/components/prism-gallery`), a `wtc-gl` WebGL2 scroll scene that renders the plate as a field of prisms with ported GLSL. Each plate morphs into the next through a simulated flow field; `clipToViewport` scissor-clips the canvas to the stage; Explore disables it so the prisms can bleed beyond the frame. Tuning lives in `presets.ts` — a soft Home reference preset (kept for the playground) and the live Explore preset — with the same props exposed by the component: `fov`, `params`, `aspectRatio`, `animateInitial`, `clipToViewport` and `autoplay`. The DOM fallback (a known-size slide deck plus 80×50 thumbs, `next/image`, keyboard buttons and `aria-current`) is **server-rendered** so the section is in the HTML and the stage reserves its aspect ratio before WebGL mounts; the renderer and wall are created client-side only, and if WebGL2 or the context is unavailable the plain slider stays visible. `prefers-reduced-motion` and `?motion=off` skip WebGL and autoplay entirely; autoplay also pauses on hover, focus and when the stage leaves the viewport (no explicit pause button yet — documented as debt). The playground at `/design/prism-gallery` (dev by default; `notFound()` in production, openable on previews or a production build with `PRISM_PLAYGROUND=1` outside Vercel production; noindex, with a dev-only **Prism** header link) exposes every `PrismParams` slider, `fov`, `bricks`, `autoplay`, `animateInitial`, `clipToViewport`, aspect ratio, width, Home/Explore presets, reset and a copyable JSON snapshot; every control (preset, layout, behavior and all 16 `PrismParams`) carries a Spanish hover/focus tooltip explaining what it changes.
- Detail page: full site container (max 1400px); 3/5 image + 2/5 solid-frost info panel at `md` (`grid-cols-5`), so the screenshot dominates and the panel breathes. Below the grid, **More platinums for this game** lists up to six published plates of the same game (RAWG `gameId` first, exact case-insensitive name as the fallback for unlinked plates), best-voted first, each a regular `PlatinumCard`, with a "See all" link to `/games/[gameId]` when the plate is linked (Explore's search otherwise).
- Game page (`/games/[gameId]`): a `panel-solid` header (Back to Explore, `field-mark` "Game", one `h1` with the canonical title, honest subtitle and the upload CTA), a four-tile stat row (three `field-mark`/`tabular` tiles plus a CSS platform split with bars), then a two-column grid — latest 24 plates and, with at least three plates, the most-voted six as regular `PlatinumCard`s next to a `panel-solid` **Top hunters for this game** list (rank, avatar, profile link, plate/vote counts) with a "Browse all in Explore" link. Invalid ids or games with no published plates 404.
- Hall of Fame: two boards behind pill toggles — **Platinums** (a 3-up `items-end` grid at `md`; the champion sits highest at `-translate-y-28`, 2nd at `-translate-y-8`, 3rd at `0` for an F1-style step; podium frames are uniform `aspect-video` with `object-cover`, no letterbox; hover is a per-metal **shimmer sweep** (`podium-shine`, 3.5s ease-in-out) + a symmetric metal **glow** (`hover:shadow-[0_0_28px_-6px_var(--shine)]`) + `hover:scale-[1.02]`, and on mobile a subtle per-rank `scale` realce (1.03 / 1.015 / 1); ranks 4–10 are list rows under a plain centered heading "Rest of the Top 10" whose hover is a symmetric magenta `shadow-glow`, no background change) and **Trophy hunters** (`?board=hunters`, a top-3 hunter podium with a "Your standing" banner above it and ranked avatar rows under a plain "Rest of the board" heading; the same shimmer + glow + scale hover). Both boards share the Global / My circle scope toggle, so the scope survives switching boards.
- Auth: chromeless 50/50 split at `lg` for the whole family — login, register, forgot/reset password and verify email; the form lives in a `panel rounded-2xl p-8` capped at `max-w-sm`. Login/register keep the marketing highlights; the utility flows swap that side for an ambient SVG illustration (confirmed envelope, shield + key) plus flow-specific microcopy, with the global header/footer hidden.
- About: kicker + display statement, a strip of four `.panel` counters fed by real Prisma aggregates (`getCommunityStats`), two mission panels in frost, the five-step How It Works (neutral frost circles with ink lucide icons and `field-mark` numbers — no external media), four "rules of the board" chips, and a closing CTA panel; all copy stays claim-free (real numbers only).
- Pricing: kicker + statement, three frost cards (Free in `panel-solid` as the current plan — 3 uploads/month, watermarked; PRO at 7€/month and PLATINUM as honest "Coming soon" with disabled buttons), a "what Supporters will never get" panel (no paid votes, ranks or shortcuts), a tip-jar panel (live Ko-fi link, tips unlock nothing and grant no perks) wrapped in the slow **platinum metal frame** (`.metal-frame` rotating conic border ring + `.tipjar-panel` diagonal sheen, both static under `prefers-reduced-motion`) and a note that nothing is purchasable until billing exists. Upload quotas and watermark entitlements live in `src/lib/plans.ts` — the single source of truth. Free/watermark FAQ answers deep-link here; the footer carries a support strip (framed prompt + Ko-fi CTA, `.footer-support`) above the compact links row. Both Ko-fi links (`KoFiLink`, placements `pricing`/`footer`) fire the Umami custom event `ko-fi-click`.
- Upload: under the card description a quota line — plan `field-mark` chip plus "N of M used · the live-green K upload(s) left this month" (or "Unlimited uploads this month"); at 0 the submit button reads "Monthly limit reached" and the line offers the Pricing deep link. The watermark row shows the visitor's real plan chip and reflects `planConfig(plan).watermark` (locked checkbox, never editable). The **Platinum Title** field (required, 3–120 chars) sits above Game Name: the hunter's own headline ("Platinum #1 – Tomb Raider") used as the card/detail heading, with the game name kept as the subtitle (plates created before the field existed fall back to the game name). The **Game Name** field is a RAWG-backed combobox (`GameNameField`): search icon, debounced listbox with title + year, keyboard arrows/Enter/Escape, a live-green "Linked to RAWG" badge with a **Change title** escape hatch, and a plain-text fallback (no key, API failure or unmatched title). After submitting, the success screen shows the plate's mosaic under a red "Under review" ribbon with a pulsing "Waiting for the screener…" line; an owner-only status poll (`getPlatinumModerationStatus`, every 2s, capped at 2 min) flips it to a green **Published** ribbon, swaps in the real screenshot and fires the brand confetti (`firePlatinumPublishedConfetti`) the moment the screener clears it — a HIDDEN verdict locks the screen in its red state instead.
- Profile: centered header (avatar, handle, four tabular counters, Follow / **Edit profile**) followed by pill tabs `Gallery | Stats | About` — gallery on the bare `/u/<handle>` URL, `?tab=` for the rest. Gallery keeps the masonry + filter shell and is the only tab that queries plates; About is a single `panel-solid` with the bio, a small `PlayStation profiles` kicker (count on the right) over a `sm:grid-cols-2` list of profile rows — provider favicon, site name, handle and an external arrow — and the join month as a quiet footer line. Only the owner sees the edit shortcut; when their profile is incomplete (avatar, bio, PSN link) About leads with one dashed **Complete your profile** checklist (`N of 3 done` + a single CTA to `/settings#profile`) instead of scattered inline CTAs; the same shared card sits at the top of Settings → Profile (without the CTA) so the owner sees it even while browsing someone else. Stats is a 2×2 frost grid — monthly **canvas bars** (`echarts` bar, count labels, active/all toggle), a **cumulative** area chart (`echarts` core + line/bar/pie, lazy-loaded in its own chunk), top voted, and a platform **donut** whose legend repeats the slice colors under the canvas — closed by up to four number tiles (longest streak, best month, average per active month, and **Board standing**: "Ahead of X% of trophy hunters" from published plates/votes, hidden below 10 trophy hunters). All three canvases are paired with an `sr-only` table (captioned pace/cumulative/platforms; the cumulative one lists running totals), re-theme when `.dark` flips (MutationObserver) and drop animation under `prefers-reduced-motion`. Chart colors resolve from `--chart-1…5` through a canvas probe, so the canvas and the HTML legend cannot drift; charts honor `min-w-0` + `overflow-hidden` so an ECharts canvas never widens the grid on mobile.
- Container gotcha: the theme redefines `--container-sm/md/lg/xl` to `100%` (only `2xl` is 1400px), so `max-w-md`/`max-w-lg` mean full width. Dialogs that should stay compact use an explicit `max-w-[28rem]` plus `w-[calc(100%-2rem)]` (delete-account, username/discard confirms, avatar cropper).
- Settings (`/settings`): `container max-w-3xl` with stacked `panel-solid` sections (Profile, Account, Plan & billing, Danger zone) — each with an anchor (`#profile`, `#account`, `#plan`, `#danger`) and `scroll-mt-28`, where Plan & billing repeats the upload quota in the same "N of M used · K upload(s) left this month" wording as `/upload` (remaining count in live green), plus a compact pill nav of anchors under the header (not sticky) that highlights the active section via `aria-current="location"` and records the last section at the bottom of the page. In-page anchors smooth-scroll globally (`html { scroll-behavior: smooth }`, disabled under `prefers-reduced-motion`). Each section leads with an `h2` in the headline face, never a kicker; avatar row is an 80px ringed avatar plus outline/ghost actions; forms use the standard hairline inputs and one primary save per group; password fields stack one per row (`max-w-md`), PSN links are one divided list (provider favicon + select + nickname + trash, URL preview underneath) with a "+ Add profile" action — on mobile each row stacks the provider above nickname + trash, returning to one compact row at `sm`, and the add button fills the available width; the danger section is the only one with the destructive border/text and an ink-scrim confirmation dialog (typed handle + password). Avatar upload opens a dialog with a round crop mask over a square 512 export (drag + zoom) and a "Screening…" confirm state; username changes use the same ink-scrim confirmation pattern, with a structured list for broken links, permanent reservation and the exact next-change date.
- Toasts: a deck of at most 3 in the fixed viewport with a 24px bottom inset plus safe-area (`pb-[calc(1.5rem+env(safe-area-inset-bottom))]`) so it never kisses the edge. Cards never overlap: a real 8px gap plus a 3%-per-depth scale (bottom origin) narrows the older cards, so every edge is visibly apart; newest in front, older behind with lower z-index, `inert`/`aria-hidden` and no close button. Radix portals append in mount order, so the gap belongs to every card except the oldest (the top of the DOM). The front toast carries a 2px bottom progress line that tracks the 5s removal timer and pauses with it — hovering or focusing the deck also un-scales it, and a **hidden tab pauses timers and bar** (`visibilitychange`) so notices are not spent unseen. Identical text fired within 1.5s is **collapsed into one card**; a rightward **swipe** dismisses on touch. Reduced-motion keeps the deck but drops transitions.
- Header: sticky `h-16` frost bar that tucks away (`translateY(-100%)`, 300ms `--ease-bloom`) on scroll-down past 96px and returns on scroll-up; `:focus-within` always reveals it and reduced-motion disables the behavior. A single `SessionRefresh` watcher re-reads the session on focus/visibility after a 30s throttle, and a `BroadcastChannel` refreshes the other open tabs immediately when avatar or username changes. Footer: the console's black shell (`ink-void`, both themes) — sky-white text, `white/70` links, `night-muted` field-marks, 3 columns at `md`.

## Elevation & Depth

Layered frosts on light: the graph-paper field sits at `z-index: -10` fixed behind everything, translucent chrome floats above it, solid frost carries content, and white pills sit on top of that. Depth is declared with blue-inked diffuse shadows (never black, never hard-offset) and the magenta bloom marks selection. When a plate blooms, the field itself steps back — `body[data-bloom='deep']` blurs the field 6px and bumps saturation while the row is hovered/focused.

### Shadow Vocabulary
- **Lift** (`--lift`: `0 14px 34px -22px hsl(207 60% 28% / 0.4)`): resting elevation on plates, cards, primary buttons, active nav pill.
- **Bloom** (`--bloom`: `0 0 0 3px hsl(322 100% 65% / 0.8), 0 22px 48px -20px hsl(207 60% 28% / 0.45)`): the single selection/hover state, always paired with `translateY(-10px) scale(1.04)`.
- **Glow** (`--glow`: `0 0 0 1px hsl(322 100% 65% / 0.45), 0 0 28px -4px hsl(322 100% 70% / 0.5)`): a **symmetric halo with no vertical offset**, so it reads as light around a row rather than a shadow lifting from below. Reserved for the Hall of Fame "Rest of the board / Rest of the Top 10" list rows (`shadow-glow`). The podiums use their own per-metal shimmer + glow instead of the browse bloom.
- **Panel Drop** (`0 18px 42px -30px hsl(209 60% 22% / 0.4)`): the `.panel` frost's own soft drop.
- **Champion Aura** (`--champion-aura`: `0 16px 40px -22px hsl(38 90% 42% / 0.45)`): amber drop, Hall of Fame 1st place only (legacy token, remapped warm in the new world).
- **Ink Scrim** (`hsl(212 38% 16% / 0.55)` + `backdrop-blur-sm`): dialog/sheet/alert overlays — the only dark thing in the world, and it is a veil, not a surface.

### Named Rules
**The Blue-Ink Shadow Rule.** Every shadow tints from `hsl(207 60% 28%)` (or its amber champion exception). Black shadows do not belong on cloud.
**The Field Steps Back Rule.** Selection dims the environment: while the browse row holds focus, the field blurs to 6px so the bloomed plate is the brightest thing on screen.

## Shapes

Base radius is 10px (`--radius: 0.625rem`); derived steps: 6 / 8 / **10** / 14 / 16, plus full pills. The 10px step (`lg`, the chip/dialog radius) covers dialog & sheet corners and the literal scrollbar-thumb radius; badges read as 8px chips at `rounded-md`; browse plates are 14px (`rounded-xl`); frost cards and section shells are 16px (`rounded-2xl`); buttons, nav pills, rank chips, the month strip, and the "Rest of the Top 10" pill are fully round. Borders are frost-white (`hsl(0 0% 100% / 0.65)` on `.panel`) or cloud-edge (`hsl(207 36% 84%)` on `.panel-solid`); plates carry a 1px white ring; the submit slot is the only dashed shape (2px, ink-black at 0.35, solidifying to 0.70 on hover). Spoiler treatment is frost, not black-out: image blurred 22px and scaled 1.08 under a `hsl(210 60% 99% / 0.42)` frosted veil (full cards use a 0.86 veil with `blur(10px)` frost on the row tile).

## Components

### Buttons (all pill, 15px-16px bold type, 40px tall; sm 36 / lg 48)
- **Primary:** ink-black fill, sky-white text, resting `--lift`, hover escalates to `--bloom`; focus-visible = 2px ring `--ring` + 2px offset.
- **Outline (the frost button):** `hsl(0 0% 100% / 0.65)` + `backdrop-blur`, white 70% border, deep-ink text; hover to white 95% + lift. The default secondary everywhere (Sign in, Load more, Reveal screenshot).
- **Secondary:** white 85% with a 1px white ring; **Ghost:** bare text, hover white 55%; **Link:** ink-black underline; **Destructive:** alert-red.

### Chips
- **Rank chip:** absolute on the plate's top-left, white 85% pill, 12px bold tabular `#N` in ink-black, backdrop-blurred.
- **Platform badge:** outline chip, `rounded-md`, `text-xs font-semibold`, ink text — a data chip, never a colored tag.
- **Unread badge:** soft-pink pill using `--badge-new` (12% magenta in light, 16% in dark) with `--badge-new-foreground` (34% / 62%); `text-[11px]` bold uppercase. It is the only non-selection use of magenta because it marks the unread state, and both pairs clear WCAG AA on the frost panel.

### Notifications
- Filter pills read `Unread | All | Moderation` (Moderation only for moderators), with a 2px `ring` on keyboard focus. The bare `/notifications` URL opens `Unread` while `counts.unread > 0` and falls back to `All`; every pill carries an explicit `?filter=all|unread|moderation` so All stays reachable with unread notices pending. The active pill uses the standard ink fill and tabular counts. Unread cards wear the same soft-pink ring as the badge and expose a per-notice check action; on phones those check/delete actions collapse into one `⋯` menu, while `sm` keeps both icons. **Mark all as read** from Unread replaces the route with All. The list loads 30 at a time and grows by 30 up to 150 through a centered **Load more** action (`scroll={false}`).

### Cards / Containers
- **Frost card (`.panel-solid`):** 92% frost, cloud-edge border, 16px corners, `--lift`; gallery cards add a uniform 500ms mount fade (`animate-in fade-in slide-in-from-bottom-3 duration-500`) — deliberately no per-card stagger — and hover to `--bloom` (shadow only; the image scales 1.02).
- **Section shells:** 74% `.panel` with rounded-2xl and p-6→p-10 (home below-fold, explore filter card, header, footer).

### Browse Plate + Race Row (signature)
- Tile: 16:9 plate, 14px corners, white ring, resting lift. Bloom (hover, focus-visible, or `[data-selected]`) lifts it 10px at 1.04 with the ice ring; the plate itself carries no caption — game, trophy hunter and votes live in the link's `aria-label` and on the detail page. Selection is *resting*: it persists without a mouse and is moved by Arrow keys with `scrollIntoView` centering; the last slot is always the dashed Submit plate. Row hover/focus deepens the field blur.

### Dialogs / Sheets / Alerts
- Ink scrim + light blur; content is `--background` with 1px border and 10px corners; sheets slide from the right at `w-72` for mobile nav (same pill list, full-width active pill).

### Navigation
- Sticky frost bar, `h-16`; pills 15px/600, idle `text-secondary-foreground/80` with white-50 hover; **active** = `pathname === link.href` exact match → white 85% pill, ink-black text, lift, white ring, `aria-current="page"`. Upload is the only filled pill in the bar.

### Inputs / Browser Surfaces
- Inputs take the hairline border and 8px radius; caret is ink-black; text selection is magenta at 0.22 over ink-black; scrollbars are thin, ink thumbs (58% → 44% on hover) on transparent tracks. Global fallback focus: 2px ice outline, 2px offset.

### Vote Control
- Ghost button + heart; unvoted muted-ink, hover/voted alert-red (filled heart at scale 1.1). A successful like fires the system's action micro-animation: a 520ms beat — a 1→1.28→0.96→1 heart pop, a filled halo expanding behind it, a ring expanding to 1.6× while it fades, and eight sparks radiating 17px (23px on the detail CTA). All of it is drawn in the reserved alert-red, pinned rather than inherited, because the button's own color transition would otherwise paint the opening frames grey; on Night Console the whole vote (heart, count and burst) reads from `--vote-red`, one step brighter than `--destructive` so it never reads as grey on navy. The detail CTA never becomes a solid red block — a voted plate reads as a red-tinted pill (10% alert-red, 1px red ring) with the red heart and a red burst inside it, so the red stays on the heart and the count, exactly as on the card. Sparks are opaque from the first frame and only fade at the end. It fires only on the like: never on mount, retract or a failed-vote rollback, and never under `prefers-reduced-motion` or `?motion=off`, which keep the color/fill change alone. The only other celebration is the account milestone: confirming the email fires a one-shot brand-duotone confetti (canvas-confetti, lazy-loaded) with the same motion guards. The control keeps full opacity while the vote is in flight — the burst plays during that window and the base disabled 50% would wash it to grey; only the owner’s own plate stays dimmed. Tabular count beside it; the state lives in `aria-pressed` and the button’s accessible name (which carries the count), so no live region re-announces a bare number on top of that.

## Do's and Don'ts

### Do:
- **Do** keep every surface light in the day world: frost on cloud, ink text; the only dark layer is the modal scrim (`hsl(212 38% 16% / 0.55)`). In the Night Console the same discipline inverts: dark frost on ink-navy ground, sky-white text.
- **Do** keep the field fixed (paper, masked grid, whisper duotone glows); the only thing `race.ts` drives is the days-left copy — no surface picks weather.
- **Do** use the single `--bloom` treatment for hover, focus, and resting selection, and keep exactly one resting selection per browse row.
- **Do** reserve `.field-mark` (11px/700/0.22em) for data labels and render every changing count with `tabular-nums`.
- **Do** use the two frosts correctly: 74% `.panel` for chrome, 92% `.panel-solid` for content surfaces.
- **Do** show screenshots at native aspect ratio (contained on a cloud mat when the shape matters, as on the detail page).
- **Do** state real database counts or say the board is empty ("be the first plate of {month}") — live honesty is part of the world.
- **Do** honor `prefers-reduced-motion` (and `?motion=off`): static field, no hover lift, no blur, no intro, no verification confetti, marquee and sticky-deck degrade to plain scroll, the theme hand-off swaps instantly, selection stays the magenta ring alone.

### Don't:
- **Don't** reintroduce dark chrome, black panels, or black shadows — depth tints from `hsl(207 60% 28%)`.
- **Don't** put kickers/eyebrows above headings; tracked caps are data, not decoration.
- **Don't** reproduce PlayStation logos, glyphs, or the button symbols; fan product, own marks.
- **Don't** invent social proof, launch claims, or fake counts.
- **Don't** add looping or ambient motion beyond the marquee (which yields to the visitor); the intro fires once and `clearProps` so bloom keeps working.
- **Don't** paint the field with gradients or phase skies — flat paper, whisper glows, masked grid, full stop.
- **Don't** stagger platinum-card mount fades; the uniform 500ms wash is the deliberate choice.
- **Don't** let red (vote/destructive) or the amber podium family wander off their reserved jobs.
- **Don't** build new surfaces on the last legacy utility (`shadow-champion`); it survives only for the Hall of Fame champion's resting aura and retires when the podium rebuilds.

## Legacy & Reserved (carried, not canonized)

`--chart-1…5` feed the Stats charts (donut slices, legend dots and the cumulative line): a data-viz series, never brand color. The canvas resolves them from `:root` at mount; the hex list in `src/lib/chart-theme.ts` is only the first-paint fallback. `--ice-soft` is the defined soft step of the magenta family with no consumer yet. The race clock no longer reaches the DOM as a visual phase — `getRaceState` supplies only `daysLeft` and `monthLabel` for copy. The cloud mat and the dusk-amber crown family are real tokens (`--cloud-mat`, `--dusk-amber`, `--dusk-amber-bright`, mapped as `--color-mat`/`--color-dusk`/`--color-dusk-bright`) instead of inline `hsl()` values. (The old `.platinum-text`/`.platinum-plate`/`.platinum-edge`/`.stage-light` utilities and their `--platinum*`/`--spot*` remaps had no consumers and were deleted; the unused `ui/carousel.tsx` and the deprecated `PlatinumCard` `top` variant — the last black-gradient surface, which the world forbids — are gone too.)
