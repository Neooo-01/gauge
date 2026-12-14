# Gauge

**What will your AI bill be?** Live prices, cost calculators and a daily price-change log for 366 AI models, plus fixes for 720 Node.js, Postgres, HTTP and exit-code errors.

A static Astro site, rebuilt every morning by GitHub Actions from open data, deployed to Cloudflare Pages. It costs nothing to run. See [SCALING.md](SCALING.md) for the revenue plan.

## Your day: about 2 minutes

```
npm run today
```

This pulls the morning's prices and opens a private page on your computer. Click **Send all** to post to Bluesky, Mastodon and Telegram at once. X and LinkedIn are one click each: the post opens ready to publish. You can edit any post before it goes out. A short checklist tells you if anything else needs you, such as a stale price update on a Monday Search Console check.

Everything else (prices, history, build, deploy, search-engine pings) runs by itself at 07:00 IST. On days when no price changed, the job only records that it checked and skips the build, which takes about 30 seconds.

## One-time setup

### 1. Accounts

| What | Account | Why |
|---|---|---|
| Canonical repo | Main GitHub account | Where the code lives |
| Actions mirror | Second GitHub account | Runs the daily job; pushes the day's data back to the main repo |
| Cloudflare | Your choice | Hosts the site on `gauge.pages.dev` |

Pushing from your computer goes to both repos at once (`git push`), because `origin` has two push URLs. The second account adds the main account as a collaborator on the mirror, so one sign-in covers both.

### 2. GitHub Actions settings, on the mirror repo

Settings > Secrets and variables > Actions.

**Secrets**

| Name | Where to get it |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare > My Profile > API Tokens > Create Token > "Edit Cloudflare Workers" template, or a custom token with Account > Cloudflare Pages > Edit |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare dashboard, right-hand sidebar of any zone or Workers & Pages |
| `INDEXNOW_KEY` | Any 32 hex characters: `python -c "import secrets; print(secrets.token_hex(16))"` |
| `MAIN_REPO_TOKEN` | Main account > Settings > Developer settings > Fine-grained tokens. Only the `gauge` repo, Contents: Read and write. Lets the daily job save price history to the main repo too. |

**Variables**

| Name | Value |
|---|---|
| `ACTIONS_REPO` | `<second-account>/gauge`, so only the mirror runs the job |
| `MAIN_REPO` | `<main-account>/gauge` |
| `SITE_URL` | `https://gauge.pages.dev`, or your domain later |
| `CF_PAGES_PROJECT` | `gauge` (optional) |

Revenue variables (`PUBLIC_AD_PROVIDER`, `AFF_*_URL` and others) are listed in [SCALING.md](SCALING.md). Leave them unset until you are approved: nothing shows until they exist.

On the main repo, set only `ACTIONS_REPO` to the same value, so it never runs the job itself.

### 3. Cloudflare Pages

Nothing to click: the first run of the daily job creates the `gauge` Pages project and deploys to it. Don't connect Git in Cloudflare, because the job does the deploying.

### 4. Social posting keys (your computer only)

Copy `.env.example` to `.env` and fill in whichever channels you use. `.env` is never committed.

- **Bluesky:** Settings > Privacy and security > App passwords
- **Mastodon:** Preferences > Development > New application, scope `write:statuses`
- **Telegram:** message @BotFather, `/newbot`, then add the bot as an admin of your channel

### 5. Search engines

Add the site to Google Search Console and Bing Webmaster Tools, then submit `https://gauge.pages.dev/sitemap-index.xml`.

## Working on the code

```
npm install
npm run sync       # fetch today's data (Python 3, standard library only)
npm run dev        # local site on http://localhost:4321
npm run verify     # all tests, type check, build, SEO audit, built-site tests
```

| Folder | What's in it |
|---|---|
| `scripts/sync_datasets.py` | Downloads LiteLLM prices, HTTP codes, Postgres and Node.js errors, cleans them, records price history, and tells the daily job whether anything changed |
| `scripts/node_errors.py` | Parses the Node.js error docs and adds our fixes |
| `scripts/backfill_history.py` | Rebuilds price history from LiteLLM's git history (one-off) |
| `scripts/submit_indexnow.mjs` | Tells Bing and others about new and changed pages |
| `scripts/audit_seo.py` | Fails the build on missing or duplicate titles, descriptions, h1s or canonicals |
| `src/` | The Astro site. Brand colors are in `src/styles/global.css`; revenue switches in `src/config/monetization.ts` |
| `src/data/generated/` | Today's data (committed by the daily job) |
| `src/data/history/` | Price history and the change log (committed by the daily job) |
| `ops/` | The daily console: post writer, senders, local server and page |
| `tests/` | 35 Python tests, 24 Node tests, 11 built-site tests |

Brand: Ink `#111418`, Bone `#F4F2EC`, Signal `#FF5B1F`. Instrument Sans and JetBrains Mono, self-hosted.

## Data and licences

Model prices from [BerriAI/litellm](https://github.com/BerriAI/litellm) (MIT). HTTP status codes from [prettymuchbryce/http-status-codes](https://github.com/prettymuchbryce/http-status-codes) (MIT). Postgres error codes from the PostgreSQL source (PostgreSQL licence). Node.js error descriptions from the [Node.js docs](https://github.com/nodejs/node) (MIT). Prices are list prices; always confirm on the provider's own page before committing to a budget.
