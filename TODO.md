# To do

Work top to bottom. Step 1 puts the site live.

Add every secret and variable to the **mirror**, signed in as Neooo-01: [Neooo-01/gauge > Settings > Secrets and variables > Actions](https://github.com/Neooo-01/gauge/settings/secrets/actions). Never put keys in a file that gets committed.

## 1. Put the site live (10 min)

- [ ] Create a free [Cloudflare](https://dash.cloudflare.com/sign-up) account
- [ ] Secret `CLOUDFLARE_API_TOKEN`: My Profile > API Tokens > Create Token > Custom token, with Account > Cloudflare Pages > Edit
- [ ] Secret `CLOUDFLARE_ACCOUNT_ID`: copy it from the Workers & Pages page
- [ ] [Actions](https://github.com/Neooo-01/gauge/actions) > Daily rebuild, deploy and post > Run workflow
- [ ] Open https://gaugeai.pages.dev. If Cloudflare gave the project a different address, change the `SITE_URL` variable to it and run the workflow again

Don't connect Git inside Cloudflare. The daily job does the deploying.

## 2. Keep both repos the same (3 min)

- [ ] Signed in as **The-Neo-Programmer** (092): Settings > Developer settings > Fine-grained tokens > Generate. Only the `gauge` repo, Contents: Read and write, longest expiry
- [ ] Save it on the **mirror** as secret `MAIN_REPO_TOKEN` (`MAIN_REPO_SECRET` also works)
- [ ] Set a reminder to replace it before it expires

## 3. Automatic posts (5 min each, all optional)

A channel starts posting on the next daily run after its secrets are added.

| Channel | Secrets | Where to get them |
|---|---|---|
| Bluesky | `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD` | Settings > Privacy and security > App passwords. The handle looks like `name.bsky.social` |
| Mastodon | `MASTODON_INSTANCE`, `MASTODON_TOKEN` | Preferences > Development > New application, scope `write:statuses`. The instance looks like `https://mastodon.social`. Mark the account as automated in its profile settings |
| Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Message @BotFather, send `/newbot`, then make the bot an admin of your channel. The chat ID is `@yourchannel` |

## 4. LinkedIn page (10 min, then 5 min every Monday)

- [ ] Create a company page named **Gauge**
- [ ] Logo: `brand/linkedin-logo.png`. Cover: `brand/linkedin-banner.png`
- [ ] Tagline: *Live prices and cost calculators for every major AI model.*
- [ ] On the mirror repo, click Watch > All activity so GitHub emails you the posts
- [ ] **Every Monday:** open the new [issue](https://github.com/Neooo-01/gauge/issues), then copy and schedule the 7 posts with LinkedIn's clock icon

## 5. Search engines (10 min, once the site is live)

- [ ] [Google Search Console](https://search.google.com/search-console): add `https://gaugeai.pages.dev` as a **URL prefix** property and choose the **HTML tag** method
- [ ] Copy only the `content="..."` value into the **variable** `PUBLIC_GOOGLE_VERIFICATION`, run the workflow, then click Verify
- [ ] Sitemaps > submit `sitemap-index.xml`
- [ ] [Bing Webmaster Tools](https://www.bing.com/webmasters): sign in and choose Import from Google Search Console
- [x] `INDEXNOW_KEY` secret, so Bing hears about page changes daily

## 6. Turn on revenue (once people are visiting)

Add these as **variables**, not secrets. Each one shows on the site after the next run.

**Ads: pick one**

- [ ] [EthicalAds](https://www.ethicalads.io/publishers/), the best fit for developers: `PUBLIC_AD_PROVIDER` = `ethicalads`, `PUBLIC_ETHICALADS_ID`
- [ ] Or [Google AdSense](https://adsense.google.com), which will probably need your own domain: `PUBLIC_AD_PROVIDER` = `adsense`, `PUBLIC_ADSENSE_CLIENT`, `PUBLIC_ADSENSE_SLOT`
- [ ] Or [Carbon](https://www.carbonads.net), once traffic is steady: `PUBLIC_AD_PROVIDER` = `carbon`, `PUBLIC_CARBON_SERVE`

**Partner links: paste your referral link as the value**

- [ ] RunPod `AFF_RUNPOD_URL`
- [ ] Novita AI `AFF_NOVITA_URL`
- [ ] Vast.ai `AFF_VASTAI_URL`
- [ ] MaxCloudON `AFF_MAXCLOUDON_URL`
- [ ] DigitalOcean `AFF_DIGITALOCEAN_URL`
- [ ] Vultr `AFF_VULTR_URL`
- [ ] Cloudways `AFF_CLOUDWAYS_URL`

## 7. Grow

- [ ] Month 1: post the price-change log once on Show HN and r/LocalLLaMA, and answer the comments
- [ ] Month 2–4: once Search Console shows impressions, buy a domain (about $10 a year), add it in Cloudflare Pages and change `SITE_URL`
- [ ] Mondays: check Search Console > Performance and see which pages get clicks. Add more of that kind.
