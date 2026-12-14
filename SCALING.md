# Scaling Gauge

How Gauge gets from launch to $100–200 a month, what it costs to run, and what to do when traffic grows. The figures below are estimates with stated assumptions, not promises. Replace them with real numbers from Search Console and the ad dashboards as they come in.

## What Gauge is

A static site, rebuilt every morning, that answers one question for developers: what will this AI API cost me?

- 366 models from 12 providers, each with a calculator, price sheet, price history and cheaper alternatives
- 171 head-to-head comparisons
- A dated log of every price change, launch and retirement, plus an RSS feed
- 336 error pages (HTTP, Postgres, exit codes) and 6 tools, which pull in long-tail search traffic
- 898 pages in all. It costs $0 to run.

The price-change log is the part nobody else does well. It gives people a reason to come back, it gives the social accounts something new to post each day, and it is what other sites will link to.

## Where the money comes from

Revenue turns on when you set variables in GitHub. No code changes are needed. Nothing shows until a variable is set, so the site never displays empty ad boxes or dead partner links.

| Source | How it pays | Variable to set |
|---|---|---|
| EthicalAds | Per 1,000 views, developer audience, no tracking. Apply first. | `PUBLIC_AD_PROVIDER=ethicalads`, `PUBLIC_ETHICALADS_ID` |
| Google AdSense | Per 1,000 views. Approval needs some traffic and a custom domain helps. | `PUBLIC_AD_PROVIDER=adsense`, `PUBLIC_ADSENSE_CLIENT`, `PUBLIC_ADSENSE_SLOT` |
| Carbon Ads | One small ad per page. Invite-only, so apply once traffic is steady. | `PUBLIC_AD_PROVIDER=carbon`, `PUBLIC_CARBON_SERVE` |
| RunPod | About 10% of a referred user's GPU spend for 6 months | `AFF_RUNPOD_URL` |
| Novita AI | About 10% of a referred user's API spend for 6 months | `AFF_NOVITA_URL` |
| Vast.ai | A share of referred GPU spend | `AFF_VASTAI_URL` |
| MaxCloudON | 40% recurring on GPU servers | `AFF_MAXCLOUDON_URL` |
| DigitalOcean, Vultr, Cloudways | Credit or flat bounty per new customer (Cloudways up to about $125) | `AFF_DIGITALOCEAN_URL`, `AFF_VULTR_URL`, `AFF_CLOUDWAYS_URL` |

Model and compare pages show GPU and LLM-API partners. Error pages show hosting partners. Every partner block is labelled "Partner links. We may earn a commission."

Commission terms change. Check each program's current page before you sign up.

## The math for $100–200 a month

Assumptions:

- Ad earnings of $2–5 per 1,000 pageviews. That is typical for developer content with a large share of US and EU readers. Indian and other lower-paying traffic brings it down.
- About 1 in 2,000 visitors to model pages signs up with a GPU or API partner and spends around $50 a month. At a 10% share, each one is worth about $5 a month for six months.

| Monthly pageviews | Ads | Partners | Total |
|---|---|---|---|
| 5,000 | $10–25 | $5–15 | **$15–40** |
| 15,000 | $30–75 | $20–40 | **$50–115** |
| 30,000 | $60–150 | $40–80 | **$100–230** |

So **$100–200 a month needs roughly 25,000–35,000 pageviews a month**, or about 1,000 a day.

On a new domain, expect that to take **6–12 months**. Google is slow to trust new sites with many generated pages. The first three months usually bring hundreds of visits, not thousands. Bing and DuckDuckGo index faster through IndexNow, which the daily job already pings.

## What moves the number, in order

1. **Get indexed (week 1).** Add the site to Google Search Console and Bing Webmaster Tools, then submit `/sitemap-index.xml` to both. Five minutes, once.
2. **Post every day (2 minutes a day).** Run `npm run today` and click Send all. Price changes are news to developers. A steady account on Bluesky, Mastodon and X builds a small audience that links to you.
3. **Launch once in public (month 1).** Post a Show HN with the price-change log as the hook ("I track every AI API price change, daily"). Also post where builders compare costs: r/LocalLLaMA, r/OpenAI, Indie Hackers. Post once and answer the comments. Never spam.
4. **Badges (ongoing).** Every model page offers a README badge showing its live price. Each badge someone embeds is a backlink. Mention them when you reply to people.
5. **Custom domain (month 2–4, about $10 a year).** Once Search Console shows impressions, buy a short domain and set `SITE_URL`. That helps AdSense approval and trust. Keep `gauge.pages.dev` live and add a redirect.
6. **Turn on revenue in order:** EthicalAds first, partners as soon as you are approved, AdSense once you have the domain. Don't stack several ad networks on one page.
7. **Add a dataset when the numbers say so.** The archived `docs/archive/VERTICAL_EXPANSION_SPEC.md` has ideas (cloud GPU prices, Docker and Kubernetes errors). Add one only after Search Console shows the error pages or model pages are getting clicks, so you add more of what already works.

## Signals to watch (Mondays, 2 minutes)

- **Search Console, Performance:** impressions should rise week over week from month 2. If they stay flat by month 4, the domain needs links, so do steps 3 and 4 again.
- **Pages report:** "Crawled, currently not indexed" on many model pages is normal early on. If it persists past month 6, cut thin pages (fewer reseller models, raise the bar in `cheaper_alternatives`).
- **Top queries:** whichever page type gets clicks, add more of it.

## Running costs and limits

| Piece | Free limit | Gauge today | When it bites |
|---|---|---|---|
| Cloudflare Pages | 20,000 files per deploy, 500 builds a month, unlimited bandwidth | about 1,300 files, 1 deploy a day | Around 15x the current page count |
| GitHub Actions | Unlimited minutes on public repos | about 4 minutes a day | Only if the repo goes private (2,000 minutes a month, still plenty) |
| LiteLLM price data | Public, MIT | One download a day | If the file format changes. The sync fails loudly and the site keeps yesterday's data. |
| IndexNow | Free | Only new and changed pages | Never |

If the site ever passes 20,000 files, split badges into their own Pages project, or move to Cloudflare Workers static assets.

## Safety nets already built in

- **The daily job never publishes broken data.** Tests, the type check, the build, the SEO audit and the built-site tests all run before deploy. Any failure stops the deploy, and the live site keeps yesterday's version.
- **Suspicious price moves are held.** Any change of 80% or more overnight is logged but kept out of the change log, the RSS feed and social posts. The console shows it under "Held for a look".
- **Retired models drop out by themselves** once their deprecation date passes.
- **History is saved.** Price history is committed back to the repo every day, so it survives rebuilds and can be backfilled again with `python scripts/backfill_history.py`.
