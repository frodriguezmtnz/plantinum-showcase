# 06 — Launch checklist & metrics

## A. Pre-launch checklist (owner)

Tick every item before publishing anything.

- [ ] Web deployed on Vercel with a custom domain + HTTPS.
- [ ] `NEXT_PUBLIC_SITE_URL` points at the final domain (OG cards and links render correctly).
- [ ] Production email working (account verification + password reset send real mail — Resend/Brevo, DKIM/SPF).
- [ ] Minimum content present: gallery and Hall of Fame are not empty (several real platinums uploaded before launch). Do **not** announce "monthly winners" with invented data.
- [ ] Report moderation operational, and an admin/moderator account exists with TOTP configured.
- [ ] Light analytics installed (to measure traffic by source).
- [ ] X handle available (`@PlatinumShowcase` or variant) and reserved.
- [ ] X avatar + banner ready (see `01-x-profile.md` and `07-assets-specs.md`).
- [ ] r/Trophies account exists, has a few days of normal participation, rules re-read (see `03-reddit-r-trophies.md`).
- [ ] Forum accounts registered and rules accepted (see `04-forum-intros.md`).

## B. What to measure each week

Track these in a simple table (one row per week):

| Week | Visits by source | Signups | Platinums uploaded | Votes cast | Hall of Fame | Notes |
|---|---|---|---|---|---|---|
| 1 | X: … / Reddit: … / forums: … / direct: … | … | … | … | … | … |

- **Visits by source** — which channel actually sends people (the point of light analytics).
- **Signups** — how many visitors convert to accounts.
- **Platinums uploaded** — the core action; an empty gallery kills the product.
- **Votes cast** — whether the monthly race is engaging people.
- **Hall of Fame** — that the cycle closed and crowned winners.

## C. Alarm signals (act fast)

- **A forum/subreddit post removed or an account banned** — stop posting there, read the rules again, adjust tone.
- **"Why another trophy site?" complaints** — the messaging is reading as promotion; shift to the differentiators (monthly race, spoiler/duplicate etiquette) and honest "I built it" disclosure.
- **Zero signups from a channel after a week** — either the audience is wrong or the copy doesn't land; iterate the copy, don't repost louder.
- **Spoiler screenshot featured without permission or tag** — pull it immediately; this breaks both the community's etiquette and the plan's own rules.

## D. Honesty rules (never break)

- No invented users, votes, awards, testimonials or press.
- Every public mention that names the project includes "fan-made, not affiliated with Sony/PlayStation" where relevant.
- No PlayStation/Sony logos or official trophy glyphs reproduced as if official.
- All public copy in English; match the site's voice (the screenshot is the hero, every month is a fresh race).
