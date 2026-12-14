# Project Lattice — Vertical & Dataset Expansion Spec

Use this technical checklist whenever adding a new dataset to **StackMeter** or spinning up a new **Project Lattice** node.

---

## 1. Dataset Qualification Gate
Before ingesting any new source into `scripts/sync_datasets.py`, verify all 4 checks:
- [ ] **Permissive License:** MIT, Apache-2.0, BSD, PostgreSQL, CC0, or Public Domain (attribute cleanly in `BaseLayout.astro` footer).
- [ ] **Programmatic Search Intent:** Queries have clear transactional or diagnostic intent (`"<entity> pricing"`, `"<code > fix"`, `"<a > vs <b > cost"`, `"<item> calculator"`).
- [ ] **Unique Value Per Page:** Each generated slug must produce distinct numeric specs, calculator formulas, or diagnostic commands—never swap a single noun in boilerplate paragraphs.
- [ ] **Canonical Deduplication:** Strip dated snapshots, regional ARN duplicates, and mirrored wrappers so two URLs never compete for the same keyword.

---

## 2. Adding a New Dataset to `StackMeter`
1. **Fetch & Normalize (`scripts/sync_datasets.py`):**
   - Add raw source URL to `SOURCES` and cache in `data/raw/`.
   - Write a pure `normalize_<topic>(raw)` function with deterministic sorting and unique slug enforcement.
   - Output clean JSON to `src/data/generated/<topic>.json` and include its count in `stats.json`.
2. **Type & Export (`src/lib/datasets.ts`):**
   - Define a strict TypeScript interface and export the typed array.
3. **Programmatic Route (`src/pages/<vertical>/[slug].astro`):**
   - Implement `getStaticPaths()`.
   - Render:
     - `Breadcrumbs` + unique `<h1>`
     - Interactive calculator / copy-paste snippet block
     - `AdSlot` + context-matched `AffiliateBanner`
     - `JSON-LD` schema (`SoftwareApplication`, `WebApplication`, or `TechArticle`)
     - Internal links to 4–8 related/sibling pages (prevent orphan pages).
4. **Search, GEO & Feeds:**
   - Append entries to `src/pages/search-index.json.ts`.
   - Add hub summary lines to `src/pages/llms.txt.ts`.
5. **Test & Audit:**
   - Add unit tests in `tests/test_sync_datasets.py`.
   - Run `npm test && npm run build && npm run audit` (must exit 0 with zero duplicate titles/descriptions).

---

## 3. Scaling Beyond 5,000 Pages (CI & Build Performance)
- **File Ceiling:** Keep each Astro site under **15,000 output files** (Cloudflare Pages hard limit is 20,000 files). When a vertical approaches 12,000+ pages, launch a dedicated Project Lattice node.
- **Sitemap Sharding:** `@astrojs/sitemap` automatically chunks sitemaps; configure `entryLimit: 5000` in `astro.config.mjs` once total URLs exceed 5,000.
- **Incremental IndexNow:** Run `node scripts/submit_indexnow.mjs --diff` in CI so only newly added or modified URLs are submitted per build.
