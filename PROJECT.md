# project-lattice (Gauge)

> One-file context for this project. Give an AI this file **and** ask it to read the code: this file is the map, the code is the truth.
> Generated 14 Dec 2026 during the Business/ reorganisation; update the Status and Next lines when you finish a session.

**Where:** `Business/publishing/project-lattice`  
**Family plan (how this relates to similar projects):** [`publishing/PLAN.md`](../../publishing/PLAN.md)  
**Master index:** [`Business/README.md`](../../README.md)

## What it is

**Gauge** (gauge.pages.dev): live prices, cost calculators and a daily price-change log for 366 AI models, 528 model comparisons, 720 error-fix pages (Node.js, Postgres, HTTP, exit codes) and 6 developer tools: 1,639 pages. A static Astro site rebuilt every morning by GitHub Actions from open data (LiteLLM prices, HTTP codes, Postgres errcodes, Node.js errors doc) and deployed to Cloudflare Pages. It earns from ads and partner links, both switched on with GitHub variables. README.md covers setup; SCALING.md covers the revenue plan and limits.

## Status (15 Dec 2026)

- Rebuilt and renamed from StackMeter (that name and domain belong to someone else)
- Tests: 35 Python, 24 Node, 11 built-site, all passing. `astro check` shows 0 errors, the build makes 1,639 pages in about 10 seconds, and the SEO audit is clean.
- Price history was backfilled from LiteLLM's git history: 78 real events since 23 Oct 2026
- Daily console: `npm run today`, one-click send to Bluesky, Mastodon and Telegram, with compose links for X and LinkedIn
- Repos: canonical github.com/The-Neo-Programmer/gauge (main account); the daily job runs on the mirror github.com/Neooo-01/gauge (Neo01 Google sign-in). `git push` updates both; `git pull` takes data from the mirror. A verified run on GitHub takes 45s: 35 tests pass and all 1,639 pages build in 2.5s.

## Plans and research for this project

- `SCALING.md`: the honest path to $100–200 a month, about 25–35k pageviews

## Environment variables the code reads (names only)

- Build: `SITE_URL`, `PUBLIC_AD_PROVIDER`, `PUBLIC_ETHICALADS_ID`, `PUBLIC_ADSENSE_CLIENT`, `PUBLIC_ADSENSE_SLOT`, `PUBLIC_CARBON_SERVE`, `PUBLIC_CF_ANALYTICS_TOKEN`, `AFF_RUNPOD_URL`, `AFF_NOVITA_URL`, `AFF_VASTAI_URL`, `AFF_DIGITALOCEAN_URL`, `AFF_CLOUDWAYS_URL`, `AFF_VULTR_URL`, `AFF_MAXCLOUDON_URL`
- Daily job: `INDEXNOW_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `MAIN_REPO_TOKEN`, `ACTIONS_REPO`, `MAIN_REPO`, `CF_PAGES_PROJECT`
- Console (`.env`, local only): `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD`, `MASTODON_INSTANCE`, `MASTODON_TOKEN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ACTIONS_URL`

## Files that hold secrets (do not open, print or commit; rotate the keys)

- `.env` (gitignored). No secrets are in the code. The earlier flag on `src/pages/tools/token-calculator.astro` was a false alarm caused by the word "token".

## Rules for any AI working here

1. Read the code before changing it. Run the tests first and report the real numbers.
2. Every LLM call goes through `_platform/core-kit` once it exists: free providers first; a paid model only for a paying client.
3. Indian clients pay by UPI (link or QR). No Razorpay/Stripe work unless the owner asks.
4. Never commit, print or copy the secret files above.
5. Names: one meaningful English word. No invented or buzzword names.
6. Owner time: 2-3 hours a day until April 2027, full-time after. Prefer the smallest change that ships.
7. After each round of work, update Docket: `python "C:/Users/Anura/Python/My-Projects/docket/docket.py" note . "what changed, test numbers, what's next"`, plus `status .`, `bug .` and `fix .` as they apply (run from this folder).

## Next

- Owner: finish the GitHub, Cloudflare and Search Console setup in README.md, add the social keys to `.env`, and apply to EthicalAds and the GPU partners
- Then: post daily with `npm run today` and check Search Console on Mondays. Add a dataset only once the data shows which pages get clicks.
- Build order: **#4 of 105, Wave 1 (Dec-Jan)**. See `My-Projects/BUILD_ORDER.md`.
