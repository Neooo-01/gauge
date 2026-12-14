import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import sync_datasets as sd  # noqa: E402

TODAY = "2026-12-14"


def spec(provider="openai", inp=1e-6, out=2e-6, mode="chat", **extra):
    base = {"litellm_provider": provider, "mode": mode, "input_cost_per_token": inp, "output_cost_per_token": out,
            "max_input_tokens": 128000, "max_output_tokens": 8000}
    base.update(extra)
    return base


def model(slug, inp, out, provider="openai", name=None, ctx=128000, caps=None, mode="chat"):
    return {"slug": slug, "name": name or slug, "provider": provider, "providerLabel": provider.title(), "mode": mode,
            "inputPer1M": inp, "outputPer1M": out, "blendedPer1M": inp * 0.75 + out * 0.25,
            "maxInputTokens": ctx, "capabilities": caps or [], "id": slug}


class SlugAndNameTests(unittest.TestCase):
    def test_slugify(self):
        self.assertEqual(sd.slugify("openai/gpt-4o_mini:2025"), "openai-gpt-4o-mini-2025")
        self.assertEqual(sd.slugify("claude-sonnet-4.5"), "claude-sonnet-4-5")

    def test_model_slug_has_provider_once(self):
        self.assertEqual(sd.model_slug("mistral", "mistral-medium-3.5"), "mistral-medium-3-5")
        self.assertEqual(sd.model_slug("anthropic", "claude-opus-5-5"), "anthropic-claude-opus-5-5")
        self.assertEqual(sd.model_slug("together_ai", "meta-llama/Llama-3.3-70B"), "together-ai-meta-llama-3-3-70b")
        self.assertEqual(sd.model_slug("groq", "meta-llama/llama-guard"), "groq-meta-llama-guard")

    def test_model_slug_keeps_numeric_repeats(self):
        # "3-3" is a version, not a doubled word
        self.assertIn("3-3", sd.model_slug("together_ai", "llama-3-3-70b"))

    def test_pretty_names(self):
        cases = {
            ("claude-opus-4-5", "anthropic"): "Claude Opus 4.5",
            ("claude-3-5-haiku", "anthropic"): "Claude 3.5 Haiku",
            ("gpt-5-mini", "openai"): "GPT-5 mini",
            ("gpt-4.1-nano", "openai"): "GPT-4.1 nano",
            ("o3-pro", "openai"): "o3-pro",
            ("gpt-oss-120b", "openai"): "gpt-oss-120b",
            ("gemini-3.5-flash-lite", "gemini"): "Gemini 3.5 Flash Lite",
            ("deepseek-v4-pro", "deepseek"): "DeepSeek V4 Pro",
            ("ministral-8b-2512", "mistral"): "Ministral 8B 2512",
            ("gpt-4o-mini-audio-preview-2024-12-17", "openai"): "GPT-4o mini audio preview (2024-12-17)",
            ("meta-llama/Llama-3.3-70B", "together_ai"): "meta-llama/Llama-3.3-70B",
            ("command-r-08-2024", "cohere"): "command-r-08-2024",
        }
        for (raw, prov), want in cases.items():
            self.assertEqual(sd.pretty_name(raw, prov), want, raw)


class FilterTests(unittest.TestCase):
    def test_deprecated_models_are_dropped_after_their_date(self):
        self.assertFalse(sd.is_clean_model_key("gpt-x", spec(deprecation_date="2026-12-01"), TODAY))
        self.assertFalse(sd.is_clean_model_key("gpt-x", spec(deprecation_date=TODAY), TODAY))
        self.assertTrue(sd.is_clean_model_key("gpt-x", spec(deprecation_date="2027-01-01"), TODAY))

    def test_resellers_of_closed_models_are_dropped(self):
        self.assertFalse(sd.is_clean_model_key("perplexity/anthropic/claude-haiku-5-5", spec("perplexity"), TODAY))
        self.assertFalse(sd.is_clean_model_key("perplexity/mistral-7b-instruct", spec("perplexity"), TODAY))
        self.assertTrue(sd.is_clean_model_key("perplexity/sonar-pro", spec("perplexity"), TODAY))
        self.assertFalse(sd.is_clean_model_key("together_ai/openai/gpt-5-mini", spec("together_ai"), TODAY))
        self.assertTrue(sd.is_clean_model_key("groq/openai/gpt-oss-120b", spec("groq"), TODAY))

    def test_hyperscaler_and_image_models_are_dropped(self):
        self.assertFalse(sd.is_clean_model_key("azure/gpt-5", spec("azure"), TODAY))
        self.assertFalse(sd.is_clean_model_key("fireworks_ai/accounts/fireworks/models/flux-1-dev", spec("fireworks_ai"), TODAY))

    def test_free_and_unknown_models_are_dropped(self):
        self.assertFalse(sd.is_clean_model_key("gpt-free", spec(inp=0, out=0), TODAY))
        self.assertFalse(sd.is_clean_model_key("x", spec("some_new_host"), TODAY))
        self.assertFalse(sd.is_clean_model_key("sample_spec", spec(), TODAY))

    def test_provider_alias(self):
        self.assertEqual(sd.provider_of({"litellm_provider": "cohere_chat"}), "cohere")
        self.assertTrue(sd.is_clean_model_key("command-a-03-2025", spec("cohere_chat"), TODAY))


class NormalizeTests(unittest.TestCase):
    def test_normalize_models_end_to_end(self):
        raw = {
            "gpt-5": spec(inp=1.25e-6, out=10e-6, supports_reasoning=True),
            "gpt-5-mini": spec(inp=0.25e-6, out=2e-6, supports_reasoning=True),
            "claude-sonnet-5-5": spec("anthropic", 3e-6, 15e-6, supports_reasoning=True),
            "groq/openai/gpt-oss-120b": spec("groq", 0.15e-6, 0.6e-6),
            "old-model": spec(deprecation_date="2025-01-01"),
        }
        models, providers, comparisons = sd.normalize_models(raw, TODAY)
        names = {m["name"] for m in models}
        self.assertIn("GPT-5", names)
        self.assertIn("Claude Sonnet 5.5", names)
        self.assertNotIn("old-model", names)
        gpt5 = next(m for m in models if m["name"] == "GPT-5")
        self.assertAlmostEqual(gpt5["inputPer1M"], 1.25)
        self.assertAlmostEqual(gpt5["blendedPer1M"], 1.25 * 0.75 + 10 * 0.25)
        self.assertEqual(len({m["slug"] for m in models}), len(models))
        self.assertTrue(all(c["modelA"] != c["modelB"] for c in comparisons))
        self.assertEqual({p["provider"] for p in providers}, {"openai", "anthropic", "groq"})

    def test_collapse_variants_drops_same_price_aliases_only(self):
        ms = [model("xai-grok-4-20", 2, 6, "xai"), model("xai-grok-4-20-0309-reasoning", 2, 6, "xai"),
              model("xai-grok-4-20-beta", 2, 6, "xai"), model("xai-grok-4-20-fast", 2, 6, "xai"),
              model("anthropic-claude-opus-4", 5, 25, "anthropic"), model("anthropic-claude-opus-4-5", 5, 25, "anthropic")]
        kept = {m["slug"] for m in sd.collapse_variants(ms)}
        self.assertEqual(kept, {"xai-grok-4-20", "xai-grok-4-20-fast", "anthropic-claude-opus-4", "anthropic-claude-opus-4-5"})

    def test_cheaper_alternatives_are_real_substitutes(self):
        flagship = model("big", 5, 25, caps=["Reasoning"], ctx=1_000_000)
        pool = [flagship,
                model("peer", 3, 15, caps=["Reasoning"], ctx=1_000_000),
                model("tiny", 0.02, 0.05, caps=[], ctx=8000),
                model("no-reason", 1, 2, caps=[], ctx=1_000_000),
                model("almost-same", 4.8, 24, caps=["Reasoning"], ctx=1_000_000)]
        alts = sd.cheaper_alternatives(flagship, pool)
        self.assertEqual([a["slug"] for a in alts], ["peer"])
        self.assertEqual(alts[0]["savingsPct"], 40.0)


class HistoryTests(unittest.TestCase):
    def test_first_run_is_a_silent_baseline(self):
        hist, events = sd.update_price_history(None, [model("a", 1, 2)], "2026-12-01")
        self.assertEqual(events, [])
        self.assertEqual(hist["series"]["a"], [["2026-12-01", 1, 2]])
        self.assertEqual(hist["startedAt"], "2026-12-01")

    def test_price_change_new_and_removed(self):
        hist, _ = sd.update_price_history(None, [model("a", 1, 2), model("b", 3, 4)], "2026-12-01")
        hist, events = sd.update_price_history(hist, [model("a", 0.5, 2), model("c", 9, 9)], "2026-12-02")
        by_type = {e["type"]: e for e in events}
        self.assertEqual(set(by_type), {"price", "new", "removed"})
        self.assertEqual(by_type["price"]["slug"], "a")
        self.assertAlmostEqual(by_type["price"]["changePct"], round((0.875 - 1.25) / 1.25 * 100, 1))
        self.assertFalse(by_type["price"]["review"])
        self.assertEqual(by_type["removed"]["slug"], "b")
        self.assertEqual(hist["series"]["a"][-1], ["2026-12-02", 0.5, 2])
        self.assertEqual(hist["active"], ["a", "c"])

    def test_unchanged_prices_add_no_points(self):
        hist, _ = sd.update_price_history(None, [model("a", 1, 2)], "2026-12-01")
        hist, events = sd.update_price_history(hist, [model("a", 1, 2)], "2026-12-02")
        self.assertEqual(events, [])
        self.assertEqual(len(hist["series"]["a"]), 1)

    def test_huge_moves_are_flagged_for_review(self):
        hist, _ = sd.update_price_history(None, [model("a", 1, 2)], "2026-12-01")
        _, events = sd.update_price_history(hist, [model("a", 10, 20)], "2026-12-02")
        self.assertTrue(events[0]["review"])

    def test_tiny_moves_are_recorded_but_not_announced(self):
        hist, _ = sd.update_price_history(None, [model("a", 1, 2)], "2026-12-01")
        hist, events = sd.update_price_history(hist, [model("a", 1.001, 2)], "2026-12-02")
        self.assertEqual(events, [])
        self.assertEqual(len(hist["series"]["a"]), 2)

    def test_resellers_get_no_new_or_removed_noise(self):
        hist, _ = sd.update_price_history(None, [model("h", 1, 2, provider="fireworks_ai")], "2026-12-01")
        _, events = sd.update_price_history(hist, [model("k", 1, 2, provider="fireworks_ai")], "2026-12-02")
        self.assertEqual(events, [])

    def test_merge_events_dedupes_and_sorts(self):
        a = [{"date": "2026-12-01", "type": "price", "slug": "x"}]
        b = [{"date": "2026-12-02", "type": "new", "slug": "y"}, {"date": "2026-12-01", "type": "price", "slug": "x"}]
        merged = sd.merge_events(a, b)
        self.assertEqual([e["slug"] for e in merged], ["y", "x"])
        self.assertEqual(len(sd.merge_events([], [{"date": f"2026-01-{i:02d}", "type": "new", "slug": str(i)} for i in range(1, 30)], limit=5)), 5)


class OtherDatasetTests(unittest.TestCase):
    def test_parse_postgres_errcodes(self):
        sample = """
# comment
Section: Class 23 - Integrity Constraint Violation
23505    E    ERRCODE_UNIQUE_VIOLATION                                     unique_violation
23503    E    ERRCODE_FOREIGN_KEY_VIOLATION                                foreign_key_violation
"""
        parsed = sd.parse_postgres_errcodes(sample)
        self.assertEqual([p["code"] for p in parsed], ["23505", "23503"])
        self.assertEqual(parsed[0]["classCode"], "23")
        self.assertEqual(parsed[0]["macro"], "ERRCODE_UNIQUE_VIOLATION")

    def test_normalize_http_codes(self):
        out = sd.normalize_http_codes([{"code": 429, "phrase": "Too Many Requests", "constant": "TOO_MANY_REQUESTS", "description": "Rate limit"}])
        self.assertTrue(out[0]["retryable"])
        self.assertEqual(out[0]["category"], "4xx")
        out = sd.normalize_http_codes([{"code": 404, "phrase": "Not Found", "constant": "NOT_FOUND", "description": "x"}])
        self.assertFalse(out[0]["retryable"])


class FingerprintTests(unittest.TestCase):
    def test_timestamps_do_not_count_as_changes(self):
        a = {"updatedAt": "2026-12-01", "events": [{"slug": "x", "syncedAt": "t1"}]}
        b = {"updatedAt": "2026-12-02", "events": [{"slug": "x", "syncedAt": "t2"}]}
        self.assertEqual(sd._strip_timestamps(a), sd._strip_timestamps(b))
        self.assertNotEqual(sd._strip_timestamps(a), sd._strip_timestamps({"events": [{"slug": "y"}]}))

    def test_fingerprint_is_stable(self):
        self.assertEqual(sd.content_fingerprint(), sd.content_fingerprint())


class GeneratedDataTests(unittest.TestCase):
    """The committed data the site is built from must be internally consistent."""

    def setUp(self):
        gen = ROOT / "src" / "data" / "generated"
        self.models = json.loads((gen / "models.json").read_text(encoding="utf-8"))
        self.comparisons = json.loads((gen / "comparisons.json").read_text(encoding="utf-8"))
        self.pg = json.loads((gen / "pg_errors.json").read_text(encoding="utf-8"))
        self.http = json.loads((gen / "http_errors.json").read_text(encoding="utf-8"))
        self.history = json.loads((ROOT / "src" / "data" / "history" / "prices.json").read_text(encoding="utf-8"))
        self.changes = json.loads((ROOT / "src" / "data" / "history" / "changes.json").read_text(encoding="utf-8"))

    def test_sizes(self):
        self.assertGreater(len(self.models), 200)
        self.assertGreater(len(self.comparisons), 300)
        nodes = json.loads((ROOT / "src" / "data" / "generated" / "node_errors.json").read_text(encoding="utf-8"))
        self.assertGreater(len(nodes), 300)
        self.assertGreater(len(self.pg), 200)
        self.assertGreater(len(self.http), 40)

    def test_slugs_unique_and_comparisons_resolve(self):
        slugs = [m["slug"] for m in self.models]
        self.assertEqual(len(slugs), len(set(slugs)))
        for c in self.comparisons:
            self.assertIn(c["modelA"], slugs)
            self.assertIn(c["modelB"], slugs)

    def test_no_expired_models(self):
        synced = json.loads((ROOT / "src" / "data" / "generated" / "stats.json").read_text(encoding="utf-8"))["syncedAt"][:10]
        expired = [m["slug"] for m in self.models if m.get("deprecationDate") and m["deprecationDate"] <= synced]
        self.assertEqual(expired, [])

    def test_every_model_has_history(self):
        for m in self.models:
            self.assertIn(m["slug"], self.history["series"])
            self.assertEqual(self.history["series"][m["slug"]][-1][1:], [m["inputPer1M"], m["outputPer1M"]])

    def test_events_are_well_formed(self):
        for e in self.changes["events"]:
            self.assertIn(e["type"], ("price", "new", "removed"))
            self.assertRegex(e["date"], r"^\d{4}-\d{2}-\d{2}$")


if __name__ == "__main__":
    unittest.main()
