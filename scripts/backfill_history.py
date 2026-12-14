#!/usr/bin/env python3
"""One-off: rebuild price history from LiteLLM's public git history.

Replays snapshots of model_prices_and_context_window.json through the same
normalizer and history logic the daily sync uses, so the change log starts
with real, dated events instead of being empty on launch day.

    python scripts/backfill_history.py --days 60 --every 4
"""

from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sys
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sync_datasets as sd  # noqa: E402

API = "https://api.github.com/repos/BerriAI/litellm/commits"
RAW = "https://raw.githubusercontent.com/BerriAI/litellm/{sha}/model_prices_and_context_window.json"
CACHE = sd.ROOT / "data" / "raw" / "backfill"


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Gauge-Backfill/1.0", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def commits_since(since: str) -> list[dict]:
    out, page = [], 1
    while True:
        batch = json.loads(get(f"{API}?path=model_prices_and_context_window.json&since={since}&per_page=100&page={page}"))
        out += batch
        if len(batch) < 100 or page >= 5:
            return out
        page += 1


def pick_snapshots(commits: list[dict], every_days: int) -> list[tuple[str, str]]:
    """Last commit of each day, then thinned to one per `every_days`, oldest first."""
    by_day: dict[str, str] = {}
    for c in sorted(commits, key=lambda c: c["commit"]["committer"]["date"]):
        by_day[c["commit"]["committer"]["date"][:10]] = c["sha"]
    days = sorted(by_day)
    chosen, last = [], None
    for d in days:
        if last is None or (datetime.fromisoformat(d) - datetime.fromisoformat(last)).days >= every_days:
            chosen.append((d, by_day[d]))
            last = d
    if days and chosen[-1][0] != days[-1]:
        chosen.append((days[-1], by_day[days[-1]]))
    return chosen


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=60)
    ap.add_argument("--every", type=int, default=4)
    args = ap.parse_args()

    since = (datetime.now(timezone.utc) - timedelta(days=args.days)).strftime("%Y-%m-%dT00:00:00Z")
    snaps = pick_snapshots(commits_since(since), args.every)
    print(f"{len(snaps)} snapshots from {snaps[0][0]} to {snaps[-1][0]}")

    CACHE.mkdir(parents=True, exist_ok=True)
    history, all_events = None, []
    for day, sha in snaps:
        cache = CACHE / f"{day}-{sha[:8]}.json"
        if not cache.exists():
            cache.write_bytes(get(RAW.format(sha=sha)))
        raw = json.loads(cache.read_text(encoding="utf-8"))
        models, _, _ = sd.normalize_models(raw, day)
        history, events = sd.update_price_history(history, models, day)
        all_events = sd.merge_events(all_events, events)
        print(f"  {day}: {len(models)} models, {len(events)} events")

    # Finish on today's live data so history ends where the site is
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    live = json.loads((sd.DATA_RAW_DIR / "litellm_prices.json").read_text(encoding="utf-8"))
    models, _, _ = sd.normalize_models(live, today)
    history, events = sd.update_price_history(history, models, today)
    all_events = sd.merge_events(all_events, events)

    sd.write_json(sd.HISTORY_DIR / "prices.json", history)
    sd.write_json(sd.HISTORY_DIR / "changes.json", {"updatedAt": today, "events": all_events})
    kinds: dict[str, int] = {}
    for e in all_events:
        kinds[e["type"]] = kinds.get(e["type"], 0) + 1
    print(f"Wrote {len(all_events)} events: {kinds}")


if __name__ == "__main__":
    main()
