# Gauge

**What will your AI bill be?** Gauge is a website with live prices, cost calculators and a daily price-change log for about 370 AI models, plus fixes for 720 Node.js, Postgres, HTTP and exit-code errors. About 1,640 pages, $0 a month to run.

It is a static Astro site at [gaugeai.pages.dev](https://gaugeai.pages.dev). GitHub Actions rebuilds it every morning from open data and Cloudflare Pages hosts it. It is built to earn from ads and partner links.

**Setting it up? Go to [TODO.md](TODO.md).**

## What happens every day

The job runs around 07:00–08:00 IST, takes about a minute, and GitHub stops it at 3 minutes.

1. Downloads today's prices and records what changed
2. Tests, rebuilds and checks the whole site, then deploys it. If a check fails, yesterday's site stays up.
3. Tells Bing and other search engines which pages changed
4. Posts to Bluesky, Mastodon and Telegram: the day's price changes, if any, plus one post on a model, a comparison, a price list or an error fix
5. Saves the data to the repo

**On Mondays** it also opens an [issue](https://github.com/Neooo-01/gauge/issues) with that week's 7 LinkedIn posts, each with a copy button.

Posts are templates filled from the price data, with no AI. A price that moves 80% or more overnight is probably a data error, so it is held back. Nothing is posted twice, or before its page is live. If a post fails, the run turns red and GitHub emails you.

**Your part:** about 5 minutes on Monday to schedule the LinkedIn posts.

## The two repos

| Repo | Account | Job |
|---|---|---|
| [The-Neo-Programmer/gauge](https://github.com/The-Neo-Programmer/gauge) | Main (092) | The official copy of the code |
| [Neooo-01/gauge](https://github.com/Neooo-01/gauge) | Neo01 | Mirror that runs GitHub Actions |

The mirror gets a data commit every morning, so the main repo falls behind unless you do one of these:

- **Automatic (recommended):** add the `MAIN_REPO_TOKEN` secret ([TODO.md](TODO.md), step 2). The daily job then pushes the same commit to both repos.
- **By hand:** run `npm run sync:repos`. It pulls from the mirror, then pushes to both.

Rules that keep them identical:

1. Change code on this computer, commit, then run `npm run sync:repos`. It sends the commit to both repos.
2. Never edit files on github.com in either repo.
3. To check, compare the newest commit on both pages. The IDs should match.

If the main repo ever has a commit the mirror doesn't, run `git pull --rebase origin main`, then `npm run sync:repos`.

## Working on the code

```
npm install
npm run sync            # fetch today's data (Python 3, no packages needed)
npm run dev             # local site on http://localhost:4321
npm run verify          # every test, type check, build and SEO audit
npm run linkedin        # print this week's LinkedIn posts
npm run social:preview  # print today's posts without sending
npm run today           # optional page showing what was posted
```

| Path | What's in it |
|---|---|
| `.github/workflows/` | The daily job |
| `scripts/` | Data sync, price history, search-engine pings, SEO audit |
| `src/` | The site. Colors are in `styles/global.css`, revenue switches in `config/monetization.ts` |
| `src/data/` | Today's data and price history, saved by the daily job |
| `ops/` | Post writer, senders, LinkedIn pack |
| `brand/` | Logo and LinkedIn banner |
| `tests/` | Python, Node and built-site tests |

Brand: Ink `#111418`, Bone `#F4F2EC`, Signal `#FF5B1F`, set in Instrument Sans. The logo is a G whose crossbar is a gauge needle.

## Money

Ads and partner links stay hidden until you set their variables, so the site never shows empty boxes. These are estimates, not promises: $2–5 in ad income per 1,000 views, plus about 1 GPU or API signup per 2,000 visitors.

| Views a month | Likely income |
|---|---|
| 5,000 | $15–40 |
| 15,000 | $50–115 |
| 30,000 | $100–230 |

So $100–200 a month needs roughly 1,000 views a day. A new site usually takes 6–12 months to get there.

## Limits

- **GitHub Actions:** free without limit while the repo is public.
- **Cloudflare Pages:** 20,000 files per deploy. Gauge uses about 2,000.

## Data and licences

Model prices from [LiteLLM](https://github.com/BerriAI/litellm) (MIT), HTTP codes from [http-status-codes](https://github.com/prettymuchbryce/http-status-codes) (MIT), Postgres codes from the PostgreSQL source (PostgreSQL licence), Node.js errors from the [Node.js docs](https://github.com/nodejs/node) (MIT). Prices are list prices, so confirm on the provider's page before you commit to a budget.
