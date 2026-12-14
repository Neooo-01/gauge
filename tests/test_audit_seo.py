from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import audit_seo as aseo  # noqa: E402


class AuditSeoTests(unittest.TestCase):
    def test_detects_duplicate_titles_and_clean_pages(self):
        with tempfile.TemporaryDirectory() as tmp:
            dist = Path(tmp)
            (dist / "a").mkdir()
            (dist / "b").mkdir()
            (dist / "a" / "index.html").write_text(
                '<html><head><title>Page A</title><meta name="description" content="Desc A"><link rel="canonical" href="https://example.com/a/"></head><body><h1>Page A</h1></body></html>',
                encoding="utf-8",
            )
            (dist / "b" / "index.html").write_text(
                '<html><head><title>Page A</title><meta name="description" content="Desc B"><link rel="canonical" href="https://example.com/b/"></head><body><h1>Page B</h1></body></html>',
                encoding="utf-8",
            )
            report = aseo.audit_dist(dist)
            self.assertEqual(report["htmlPages"], 2)
            self.assertEqual(report["duplicateTitleCount"], 1)
            self.assertEqual(report["duplicateDescriptionCount"], 0)
            self.assertEqual(report["missingH1Count"], 0)
            self.assertEqual(report["missingCanonicalCount"], 0)


if __name__ == "__main__":
    unittest.main()
