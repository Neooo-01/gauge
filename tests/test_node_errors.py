from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import node_errors as ne  # noqa: E402

SAMPLE = """
## Class: `SystemError`

### Common system errors

This is a list.

* `ECONNREFUSED` (Connection refused): No connection could be made because the
  target machine actively refused it.

* `EWEIRD` (Odd thing): Something odd happened on the [`net`][] socket here.

## Class: `TypeError`

## Node.js error codes

<a id="ERR_REQUIRE_ESM"></a>

### `ERR_REQUIRE_ESM`

<!--- YAML
changes: []
-->

> Stability: 0 - Deprecated

An attempt was made to `require()` an [ES Module][].

```js
require('esm-only');
```

<a id="ERR_HTTP2_SOMETHING_RATHER_LONG"></a>

### `ERR_HTTP2_SOMETHING_RATHER_LONG`

An HTTP/2 frame was sent on a stream that the peer had already **closed**.

It is _not_ retried automatically.

<a id="ERR_TINY"></a>

### `ERR_TINY`

Too short.

## Legacy Node.js error codes

### `ERR_OLD_ONE`

Removed long ago and should not appear anywhere.

## OpenSSL Error Codes

#### `CERT_HAS_EXPIRED`

The certificate has expired: the notAfter date is before the current time.
"""


class NodeErrorsTests(unittest.TestCase):
    def setUp(self):
        self.entries = {e["code"]: e for e in ne.parse_node_errors(SAMPLE)}

    def test_all_three_groups_parse(self):
        self.assertEqual(self.entries["ERR_REQUIRE_ESM"]["group"], "node")
        self.assertEqual(self.entries["ECONNREFUSED"]["group"], "system")
        self.assertEqual(self.entries["CERT_HAS_EXPIRED"]["group"], "tls")

    def test_legacy_and_thin_entries_are_skipped(self):
        self.assertNotIn("ERR_OLD_ONE", self.entries)
        self.assertNotIn("ERR_TINY", self.entries)

    def test_markdown_is_cleaned(self):
        esm = self.entries["ERR_REQUIRE_ESM"]
        self.assertEqual(esm["summary"], "An attempt was made to require() an ES Module.")
        self.assertTrue(esm["deprecated"])
        self.assertTrue(esm["curated"])
        h2 = self.entries["ERR_HTTP2_SOMETHING_RATHER_LONG"]
        self.assertEqual(h2["summary"], "An HTTP/2 frame was sent on a stream that the peer had already closed.")
        self.assertEqual(h2["details"], ["It is not retried automatically."])
        self.assertEqual(h2["area"], "HTTP/2")
        self.assertEqual(self.entries["EWEIRD"]["summary"], "Something odd happened on the net socket here.")

    def test_slugs_and_fixes(self):
        self.assertEqual(self.entries["ERR_REQUIRE_ESM"]["slug"], "err-require-esm")
        self.assertIn("import", self.entries["ERR_REQUIRE_ESM"]["fix"])
        self.assertIn("listening", self.entries["ECONNREFUSED"]["cause"])
        self.assertTrue(self.entries["EWEIRD"]["fix"])

    def test_family_lookup_prefers_specific_prefix(self):
        self.assertEqual(ne.family_for("ERR_HTTP2_X")[1], "HTTP/2")
        self.assertEqual(ne.family_for("ERR_HTTP_X")[1], "HTTP")
        self.assertEqual(ne.family_for("SOMETHING_ELSE")[1], "the Node.js runtime")

    def test_real_docs_if_cached(self):
        raw = ROOT / "data" / "raw" / "node_errors.md"
        if not raw.exists():
            self.skipTest("no cached docs")
        entries = ne.parse_node_errors(raw.read_text(encoding="utf-8"))
        self.assertGreater(len(entries), 300)
        self.assertEqual(len({e["slug"] for e in entries}), len(entries))
        for code in ("ECONNREFUSED", "EADDRINUSE", "ERR_REQUIRE_ESM", "ERR_MODULE_NOT_FOUND", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY"):
            self.assertIn(code, {e["code"] for e in entries})
        self.assertFalse([e["code"] for e in entries if "`" in e["summary"] or "](" in e["summary"]])


if __name__ == "__main__":
    unittest.main()
