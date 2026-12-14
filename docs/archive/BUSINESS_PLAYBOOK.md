# StackMeter Business & Automation Playbook ($0 Capital -> $1,000/mo)

## 1. Why This Architecture Beats Generic Programmatic Spam
1. **High-RPM Developer/AI Niche ($10–$25+ blended RPM vs. $1–$3 generic traffic):**
   - At $15 blended RPM (display ads + developer/cloud/AI affiliates), **$1,000/month requires ~2,200 daily pageviews** (~67,000/month) rather than 11,000/day on low-tier pop-under networks.
2. **Real Utility + Live Open-Source Data (Spam-Safe):**
   - Powered by `BerriAI/litellm` (MIT), `prettymuchbryce/http-status-codes` (MIT), and `postgres/postgres` (`errcodes.txt`), every page renders interactive calculators or copy-paste code diagnostics.
3. **Zero Ongoing Compute Cost ($0):**
   - GitHub Actions runs `scripts/sync_datasets.py`, tests, builds ~980+ static HTML pages, deploys to Cloudflare Pages (unlimited bandwidth on free tier), and pushes updates to Bing/DuckDuckGo/Yandex via IndexNow daily at 06:00 UTC.

## 2. Zero-Touch Deployment Checklist
1. Push this repository to a free GitHub account.
2. Create a free **Cloudflare Pages** project (`stackmeter`) or connect your GitHub repo directly in Cloudflare Pages (`Build command: npm run sync && npm run build`, `Output directory: dist`).
3. Generate an IndexNow key (any 32-char hex string, e.g. `openssl rand -hex 16`) and add to GitHub Repo Secrets:
   - `INDEXNOW_KEY`
   - `CLOUDFLARE_API_TOKEN` & `CLOUDFLARE_ACCOUNT_ID`
4. Add GitHub Repo Variables:
   - `SITE_URL` = `https://stackmeter.pages.dev` (or your custom domain once profitable)
5. Submit `https://<your-site>/sitemap-index.xml` once in **Google Search Console** and **Bing Webmaster Tools**.

## 3. Activating Monetization (No Code Edits Required)
Set GitHub Actions Variables (`Settings -> Secrets and variables -> Actions -> Variables`):
- **EthicalAds (Recommended first for dev/AI traffic, 70% rev share):**
  - `PUBLIC_AD_PROVIDER=ethicalads`
  - `PUBLIC_ETHICALADS_ID=<your-publisher-id>`
- **Google AdSense:**
  - `PUBLIC_AD_PROVIDER=adsense`
  - `PUBLIC_ADSENSE_CLIENT=ca-pub-xxxxxxxx`
- **Carbon Ads:**
  - `PUBLIC_AD_PROVIDER=carbon`
  - `PUBLIC_CARBON_SERVE=<carbon-script-url>`
- **Affiliate Tags (Cloud/AI/Database referrals in `src/config/monetization.ts`):**
  - `AFF_OPENROUTER_REF`, `AFF_TOGETHER_REF`, `AFF_NEON_REF`, `AFF_DO_REF`, `AFF_CF_REF`

## 4. Scaling Past $1,000/mo
- **Week 1–2:** Deploy on `.pages.dev`, verify IndexNow submissions, inspect Google Search Console indexing.
- **Week 3–4:** Expand `scripts/sync_datasets.py` with additional open-source datasets (e.g. Docker/Kubernetes error codes, AWS/GCP/Cloudflare pricing JSONs, Python/Node/Rust standard exception catalogs) to scale from ~1,000 to 5,000+ high-utility pages.
- **Reinvestment ($0 -> $12/yr):** Once traffic hits ~500/day, allocate first affiliate/ad payout to a dedicated `.dev` or `.io` domain to boost authority and Carbon Ads / AdSense approval rates.
