#!/usr/bin/env python3
"""Audit built dist/ HTML pages for SEO hygiene and Cloudflare Pages scale limits.

Checks:
1. Total deployment file count stays safely below Cloudflare Pages' 20,000-file cap.
2. Zero duplicate <title> tags across HTML pages.
3. Zero duplicate <meta name="description"> tags across HTML pages.
4. Every HTML page contains an <h1> and <link rel="canonical">.
"""

from __future__ import annotations

from collections import defaultdict
from html.parser import HTMLParser
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"
MAX_DIST_FILES = 18000


class PageMetaParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.in_title = False
        self.in_h1 = False
        self.title_parts: list[str] = []
        self.h1_parts: list[str] = []
        self.description = ""
        self.canonical = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        t = tag.lower()
        if t == "title":
            self.in_title = True
        elif t == "h1":
            self.in_h1 = True
        elif t == "meta" and attr_map.get("name", "").lower() == "description":
            self.description = attr_map.get("content", "").strip()
        elif t == "link" and "canonical" in attr_map.get("rel", "").lower().split():
            self.canonical = attr_map.get("href", "").strip()

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "title":
            self.in_title = False
        elif t == "h1":
            self.in_h1 = False

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)
        if self.in_h1:
            self.h1_parts.append(data)

    @property
    def title(self) -> str:
        return " ".join("".join(self.title_parts).split())

    @property
    def h1(self) -> str:
        return " ".join("".join(self.h1_parts).split())


def audit_dist(dist_dir: Path = DIST_DIR) -> dict:
    """Run SEO and file-scale audit against built static output."""
    if not dist_dir.exists():
        raise FileNotFoundError(f"Build output not found at {dist_dir}. Run `npm run build` first.")

    all_files = [p for p in dist_dir.rglob("*") if p.is_file()]
    html_files = [p for p in all_files if p.suffix.lower() == ".html"]

    titles: dict[str, list[str]] = defaultdict(list)
    descriptions: dict[str, list[str]] = defaultdict(list)
    missing_h1: list[str] = []
    missing_canonical: list[str] = []
    missing_title: list[str] = []
    missing_description: list[str] = []

    for html_path in html_files:
        rel = html_path.relative_to(dist_dir).as_posix()
        parser = PageMetaParser()
        parser.feed(html_path.read_text(encoding="utf-8", errors="replace"))

        if not parser.title:
            missing_title.append(rel)
        else:
            titles[parser.title].append(rel)

        if not parser.description:
            missing_description.append(rel)
        else:
            descriptions[parser.description].append(rel)

        if not parser.h1:
            missing_h1.append(rel)
        if not parser.canonical:
            missing_canonical.append(rel)

    duplicate_titles = {k: v for k, v in titles.items() if len(v) > 1}
    duplicate_descriptions = {k: v for k, v in descriptions.items() if len(v) > 1}

    return {
        "totalFiles": len(all_files),
        "htmlPages": len(html_files),
        "fileLimitHeadroom": MAX_DIST_FILES - len(all_files),
        "missingTitleCount": len(missing_title),
        "missingDescriptionCount": len(missing_description),
        "missingH1Count": len(missing_h1),
        "missingCanonicalCount": len(missing_canonical),
        "duplicateTitleCount": len(duplicate_titles),
        "duplicateDescriptionCount": len(duplicate_descriptions),
        "duplicateTitlesSample": dict(list(duplicate_titles.items())[:5]),
        "duplicateDescriptionsSample": dict(list(duplicate_descriptions.items())[:5]),
        "missingH1Sample": missing_h1[:5],
        "missingCanonicalSample": missing_canonical[:5],
    }


def main() -> None:
    report = audit_dist(DIST_DIR)
    print(json.dumps(report, indent=2))

    failures = []
    if report["totalFiles"] > MAX_DIST_FILES:
        failures.append(f"Total dist files ({report['totalFiles']}) exceeds safety limit ({MAX_DIST_FILES})")
    for key in (
        "missingTitleCount",
        "missingDescriptionCount",
        "missingH1Count",
        "missingCanonicalCount",
        "duplicateTitleCount",
        "duplicateDescriptionCount",
    ):
        if report[key] > 0:
            failures.append(f"{key}={report[key]}")

    if failures:
        print("SEO AUDIT FAILED:", ", ".join(failures), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
