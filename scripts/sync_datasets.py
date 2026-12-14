#!/usr/bin/env python3
"""Sync and normalize open-source datasets for Gauge pages.

Sources (all permissive open-source licenses):
- BerriAI/litellm (MIT): model_prices_and_context_window.json
- prettymuchbryce/http-status-codes (MIT): codes.json
- postgres/postgres (PostgreSQL License): src/backend/utils/errcodes.txt
- Curated POSIX / Docker / Linux exit codes & signals
"""

from __future__ import annotations

import argparse
from collections import defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import hashlib
import os
import sys
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parent))
from node_errors import parse_node_errors  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA_RAW_DIR = ROOT / "data" / "raw"
GENERATED_DIR = ROOT / "src" / "data" / "generated"
HISTORY_DIR = ROOT / "src" / "data" / "history"

SOURCES = {
    "litellm": "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json",
    "http_codes": "https://raw.githubusercontent.com/prettymuchbryce/http-status-codes/master/codes.json",
    "pg_errcodes": "https://raw.githubusercontent.com/postgres/postgres/master/src/backend/utils/errcodes.txt",
    "node_errors": "https://raw.githubusercontent.com/nodejs/node/main/doc/api/errors.md",
}

PRIORITY_PROVIDERS = [
    "openai",
    "anthropic",
    "gemini",
    "deepseek",
    "xai",
    "mistral",
    "groq",
    "cohere",
    "perplexity",
    "together_ai",
    "fireworks_ai",
    "deepinfra",
    "bedrock",
    "azure",
    "vertex_ai",
]

PROVIDER_META = {
    "openai": {"label": "OpenAI", "website": "https://platform.openai.com/docs/pricing"},
    "anthropic": {"label": "Anthropic", "website": "https://docs.anthropic.com/en/docs/about-claude/pricing"},
    "gemini": {"label": "Google Gemini", "website": "https://ai.google.dev/gemini-api/docs/pricing"},
    "vertex_ai": {"label": "Google Vertex AI", "website": "https://cloud.google.com/vertex-ai/generative-ai/pricing"},
    "deepseek": {"label": "DeepSeek", "website": "https://api-docs.deepseek.com/quick_start/pricing"},
    "xai": {"label": "xAI (Grok)", "website": "https://docs.x.ai/docs/models"},
    "mistral": {"label": "Mistral AI", "website": "https://docs.mistral.ai/getting-started/models/"},
    "groq": {"label": "Groq", "website": "https://console.groq.com/docs/models"},
    "cohere": {"label": "Cohere", "website": "https://cohere.com/pricing"},
    "perplexity": {"label": "Perplexity", "website": "https://docs.perplexity.ai/guides/pricing"},
    "together_ai": {"label": "Together AI", "website": "https://www.together.ai/pricing"},
    "fireworks_ai": {"label": "Fireworks AI", "website": "https://fireworks.ai/pricing"},
    "deepinfra": {"label": "DeepInfra", "website": "https://deepinfra.com/pricing"},
    "bedrock": {"label": "AWS Bedrock", "website": "https://aws.amazon.com/bedrock/pricing/"},
    "azure": {"label": "Azure OpenAI", "website": "https://azure.microsoft.com/en-us/pricing/details/cognitive-services/openai-service/"},
}

# LiteLLM provider ids that map onto one of our canonical providers
PROVIDER_ALIASES = {"cohere_chat": "cohere"}

# Hyperscaler resellers repeat first-party models at the same price: thin, duplicate pages
EXCLUDED_PROVIDERS = {"bedrock", "azure", "vertex_ai"}

# Closed first-party model families that open-weight hosts resell (duplicate pages)
RESOLD_FAMILIES = re.compile(r"(claude|gpt-[3-9]|gpt-4o|\bo[134]-|gemini|grok)", re.I)
# Image / diffusion models that LiteLLM lists under chat mode
NON_TEXT_MODELS = re.compile(r"(flux|stable-diffusion|sdxl|playground-v|controlnet|segmind|ssd-1b)", re.I)
RESELLER_PROVIDERS = {"perplexity", "together_ai", "fireworks_ai", "deepinfra", "groq"}

MAX_MODELS = 520
COMPARE_MODELS = 34  # 34 models -> 561 head-to-head pages
COMPARE_PER_PROVIDER = 5
# Open-weight hosts list hundreds of niche checkpoints; keep the most useful slice of each
RESELLER_CAP = 60
HISTORY_EVENT_LIMIT = 400

SKIP_KEY_PREFIXES = (
    "ft:",
    "us.",
    "eu.",
    "ap.",
    "apac.",
    "global.",
    "bedrock/us.",
    "bedrock/eu.",
    "bedrock/ap.",
    "bedrock/apac.",
    "bedrock/global.",
    "bedrock_converse/",
    "bedrock_mantle/",
    "azure_ai/",
    "openrouter/",
    "sagemaker/",
    "databricks/",
    "cloudflare/",
    "huggingface/",
)


def fetch_text(url: str, cache_path: Path, offline: bool = False) -> str:
    """Fetch a remote URL with local raw cache fallback."""
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    if offline and cache_path.exists():
        return cache_path.read_text(encoding="utf-8")
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Gauge-Sync/1.0"})
        with urllib.request.urlopen(req, timeout=25) as resp:
            text = resp.read().decode("utf-8", errors="replace")
        cache_path.write_text(text, encoding="utf-8")
        return text
    except Exception:
        if cache_path.exists():
            return cache_path.read_text(encoding="utf-8")
        raise


def slugify(text: str) -> str:
    """Convert arbitrary model or identifier strings into clean URL slugs."""
    s = text.lower().strip()
    s = s.replace("/", "-").replace(":", "-").replace("_", "-").replace(".", "-")
    s = re.sub(r"[^a-z0-9-]+", "-", s)
    s = re.sub(r"-{2,}", "-", s).strip("-")
    return s


def model_slug(provider: str, display_name: str) -> str:
    """Stable URL slug: provider prefix exactly once, no doubled words."""
    prefix = slugify(provider)
    body = slugify(display_name)
    while body.startswith(prefix + "-"):
        body = body[len(prefix) + 1 :]
    if body == prefix:
        body = ""
    body = re.sub(r"\b([a-z]{3,})-\1\b", r"\1", body)
    return f"{prefix}-{body}" if body else prefix


def canonical_display_name(raw_key: str, provider: str) -> str:
    """Produce a clean human-readable model name from a LiteLLM key."""
    name = raw_key
    if "/" in name:
        parts = name.split("/")
        if parts[0] in (provider, "vertex_ai_beta", "gemini", "mistral", "groq", "together_ai", "fireworks_ai", "deepinfra", "perplexity", "xai", "bedrock"):
            name = "/".join(parts[1:])
    name = re.sub(r"^accounts/fireworks/(?:models|routers)/", "", name)
    # "perplexity/perplexity/sonar" -> "sonar"; "mistral/mistral-x" -> "mistral-x"
    while name.lower().startswith(f"{provider}/"):
        name = name[len(provider) + 1 :]
    return name.strip()


def provider_of(spec: dict) -> str:
    """Canonical provider id for a LiteLLM spec (applies aliases)."""
    raw = spec.get("litellm_provider", "") if isinstance(spec, dict) else ""
    return PROVIDER_ALIASES.get(raw, raw)


def is_clean_model_key(raw_key: str, spec: dict, today_iso: str) -> bool:
    """Filter LiteLLM entries to active, canonical, high-signal models."""
    if raw_key == "sample_spec" or not isinstance(spec, dict):
        return False
    lower = raw_key.lower()
    if any(lower.startswith(prefix) for prefix in SKIP_KEY_PREFIXES):
        return False
    if "@" in lower or "batch-" in lower or "priority-" in lower or "flex-" in lower:
        return False
    if re.search(r"-\d{8}$", lower) and not any(p in lower for p in ("claude-", "gpt-")):
        return False

    provider = provider_of(spec)
    if provider not in PROVIDER_META or provider in EXCLUDED_PROVIDERS:
        return False

    if NON_TEXT_MODELS.search(lower):
        return False
    if provider in RESELLER_PROVIDERS:
        tail = lower.split("/", 1)[-1]
        if RESOLD_FAMILIES.search(tail) and not tail.startswith(("openai/gpt-oss", "gpt-oss")):
            return False
    if provider == "perplexity" and not re.search(r"(^|/)sonar", lower):
        # Perplexity's own models are the Sonar family; everything else is resale
        return False

    mode = spec.get("mode", "")
    if mode not in ("chat", "responses", "embedding", "audio_transcription", "audio_speech", "realtime"):
        return False

    # Skip models whose deprecation date has already passed
    dep = spec.get("deprecation_date")
    if isinstance(dep, str) and re.match(r"^\d{4}-\d{2}-\d{2}$", dep):
        if dep <= today_iso:
            return False

    in_cost = spec.get("input_cost_per_token")
    out_cost = spec.get("output_cost_per_token")
    if in_cost is None and out_cost is None:
        return False
    if (in_cost or 0) == 0 and (out_cost or 0) == 0:
        return False

    return True


VARIANT_TOKEN = re.compile(r"^(beta|latest|experimental|exp|preview|reasoning|non|\d{4}|\d{8})$")
FIRST_PARTY = {"openai", "anthropic", "gemini", "xai", "deepseek", "mistral", "cohere"}
BRAND_WORDS = {"claude": "Claude", "gemini": "Gemini", "grok": "Grok", "deepseek": "DeepSeek", "mistral": "Mistral",
               "ministral": "Ministral", "codestral": "Codestral", "devstral": "Devstral", "magistral": "Magistral",
               "pixtral": "Pixtral", "voxtral": "Voxtral", "command": "Command", "gemma": "Gemma", "embed": "Embed"}


def pretty_name(name: str, provider: str) -> str:
    """Human name for first-party models: claude-opus-4-5 -> Claude Opus 4.5, gpt-5-mini -> GPT-5 mini.

    Open-weight checkpoints keep their exact repository names, because that is what people search for.
    """
    if provider not in FIRST_PARTY or "/" in name or provider == "cohere":
        return name
    if provider == "openai" and not re.match(r"gpt-\d", name):
        return name  # o3-pro, gpt-oss-120b, text-embedding-3-small are already their official names
    date = re.search(r"-(\d{4}-\d{2}-\d{2})$", name)
    if date:
        name = name[: date.start()]
    tokens = name.split("-")
    out: list[str] = []
    for tok in tokens:
        prev = out[-1] if out else ""
        if re.fullmatch(r"\d{1,2}", tok) and re.search(r"(^|\s)\d{1,2}(\.\d{1,2})?$", prev) and "." not in prev.split(" ")[-1]:
            out[-1] = f"{prev}.{tok}"  # 4-5 -> 4.5
        elif tok.lower() == "gpt":
            out.append("GPT")
        elif prev.endswith("GPT") and re.fullmatch(r"\d+(\.\d+)?\w*", tok):
            out[-1] = f"{prev}-{tok}"  # GPT-5, GPT-4o
        elif tok.lower() in BRAND_WORDS:
            out.append(BRAND_WORDS[tok.lower()])
        elif re.fullmatch(r"\d+(\.\d+)?b", tok):
            out.append(tok.upper())  # 8b -> 8B
        elif re.fullmatch(r"v\d+(\.\d+)?", tok):
            out.append(tok.upper())
        elif tok.isalpha() and provider in ("anthropic", "gemini", "xai", "deepseek", "mistral", "cohere"):
            out.append(tok.capitalize())
        else:
            out.append(tok)
    return " ".join(out) + (f" ({date.group(1)})" if date else "")


def collapse_variants(models: list[dict]) -> list[dict]:
    """Drop dated / beta / latest aliases that cost exactly the same as their base model."""
    by_price: dict[tuple, list[dict]] = defaultdict(list)
    for m in models:
        by_price[(m["provider"], m["inputPer1M"], m["outputPer1M"])].append(m)
    drop: set[str] = set()
    for group in by_price.values():
        names = sorted(group, key=lambda m: len(m["id"]))
        for i, base in enumerate(names):
            if base["slug"] in drop:
                continue
            for other in names[i + 1 :]:
                b, o = base["slug"], other["slug"]
                if o.startswith(b + "-") and all(VARIANT_TOKEN.match(t) for t in o[len(b) + 1 :].split("-")):
                    drop.add(other["slug"])
    return [m for m in models if m["slug"] not in drop]


def cheaper_alternatives(model: dict, pool: list[dict], limit: int = 4) -> list[dict]:
    """Real substitutes: same kind of model, enough context, same key abilities, at least 10% cheaper.

    Closest in price first, so a flagship is offered other flagships, not a 3B toy model.
    """
    need = {"Reasoning", "Tool Calling", "Vision"} & set(model["capabilities"])
    min_ctx = min(model["maxInputTokens"] or 0, 128_000)
    out = []
    for alt in sorted(pool, key=lambda a: -a["blendedPer1M"]):
        if alt["slug"] == model["slug"] or alt["blendedPer1M"] <= 0:
            continue
        if alt["blendedPer1M"] >= model["blendedPer1M"] * 0.9:
            continue
        if alt["maxInputTokens"] < min_ctx or not need <= set(alt["capabilities"]):
            continue
        if any(o["name"] == alt["name"] for o in out):
            continue
        out.append({
            "slug": alt["slug"],
            "name": alt["name"],
            "providerLabel": alt["providerLabel"],
            "blendedPer1M": alt["blendedPer1M"],
            "savingsPct": round((1 - alt["blendedPer1M"] / model["blendedPer1M"]) * 100, 1) if model["blendedPer1M"] > 0 else 0,
        })
        if len(out) >= limit:
            break
    return out


def normalize_models(raw_json: dict, today_iso: str) -> tuple[list[dict], list[dict], list[dict]]:
    """Normalize LiteLLM model map into curated models, providers, and comparisons."""
    candidates: list[dict] = []
    seen_canonical: set[tuple[str, str]] = set()
    used_slugs: set[str] = set()

    # Process priority providers first so canonical provider entries win over wrappers
    provider_rank = {p: idx for idx, p in enumerate(PRIORITY_PROVIDERS)}
    sorted_items = sorted(
        raw_json.items(),
        key=lambda kv: (
            provider_rank.get(provider_of(kv[1]), 99),
            len(kv[0]),
            kv[0],
        ),
    )

    for raw_key, spec in sorted_items:
        if not is_clean_model_key(raw_key, spec, today_iso):
            continue

        provider = provider_of(spec)
        display_name = canonical_display_name(raw_key, provider)
        mode = spec.get("mode", "chat")

        # Deduplicate identical provider+display_name, dated snapshots, or vendor-wrapped duplicates
        norm_base = re.sub(r"^(meta-llama|mistralai|deepseek-ai|google|anthropic|openai)/", "", display_name.lower())
        norm_base = re.sub(r"-(?:202\d-\d{2}-\d{2}|202\d\d{4}|v\d{8})$", "", norm_base)
        dedup_key = (provider, slugify(norm_base))
        if dedup_key in seen_canonical:
            continue
        seen_canonical.add(dedup_key)

        slug = model_slug(provider, display_name)
        if slug in used_slugs:
            continue
        used_slugs.add(slug)

        in_per_tok = float(spec.get("input_cost_per_token") or 0.0)
        out_per_tok = float(spec.get("output_cost_per_token") or 0.0)
        cache_read_tok = float(spec.get("cache_read_input_token_cost") or 0.0)
        cache_write_tok = float(spec.get("cache_creation_input_token_cost") or 0.0)
        batch_in_tok = float(spec.get("input_cost_per_token_batches") or 0.0)
        batch_out_tok = float(spec.get("output_cost_per_token_batches") or 0.0)

        input_per_1m = round(in_per_tok * 1_000_000, 6)
        output_per_1m = round(out_per_tok * 1_000_000, 6)
        # Blended 3:1 input-to-output benchmark price per 1M total tokens
        blended_per_1m = round((input_per_1m * 0.75) + (output_per_1m * 0.25), 6)

        max_in = int(spec.get("max_input_tokens") or spec.get("max_tokens") or 0)
        max_out = int(spec.get("max_output_tokens") or 0)

        capabilities = []
        for flag, label in [
            ("supports_vision", "Vision"),
            ("supports_function_calling", "Tool Calling"),
            ("supports_reasoning", "Reasoning"),
            ("supports_prompt_caching", "Prompt Caching"),
            ("supports_web_search", "Web Search"),
            ("supports_response_schema", "Structured Output"),
        ]:
            if spec.get(flag):
                capabilities.append(label)
        if cache_read_tok > 0 and "Prompt Caching" not in capabilities:
            capabilities.append("Prompt Caching")

        candidates.append(
            {
                "id": raw_key,
                "slug": slug,
                "name": pretty_name(display_name, provider),
                "provider": provider,
                "providerLabel": PROVIDER_META[provider]["label"],
                "providerWebsite": spec.get("source") or PROVIDER_META[provider]["website"],
                "mode": mode,
                "inputPer1M": input_per_1m,
                "outputPer1M": output_per_1m,
                "blendedPer1M": blended_per_1m,
                "cacheReadPer1M": round(cache_read_tok * 1_000_000, 6) if cache_read_tok else None,
                "cacheWritePer1M": round(cache_write_tok * 1_000_000, 6) if cache_write_tok else None,
                "batchInputPer1M": round(batch_in_tok * 1_000_000, 6) if batch_in_tok else None,
                "batchOutputPer1M": round(batch_out_tok * 1_000_000, 6) if batch_out_tok else None,
                "maxInputTokens": max_in,
                "maxOutputTokens": max_out,
                "rpm": spec.get("rpm"),
                "tpm": spec.get("tpm"),
                "modalities": spec.get("supported_modalities") or ["text"],
                "capabilities": capabilities,
                "deprecationDate": spec.get("deprecation_date"),
                "successorModel": spec.get("successor_model"),
            }
        )

    candidates = collapse_variants(candidates)

    # Cap to the cleanest ~450 models prioritized by core providers & chat/embedding utility
    candidates.sort(
        key=lambda m: (
            0 if m["mode"] in ("chat", "responses") else 1,
            provider_rank.get(m["provider"], 99),
            m["blendedPer1M"],
            m["slug"],
        )
    )
    per_provider: dict[str, int] = defaultdict(int)
    models = []
    for cand in candidates:
        if cand["provider"] in RESELLER_PROVIDERS and per_provider[cand["provider"]] >= RESELLER_CAP:
            continue
        per_provider[cand["provider"]] += 1
        models.append(cand)
        if len(models) >= MAX_MODELS:
            break

    # Attach cheaper alternatives in the same mode
    by_mode: dict[str, list[dict]] = defaultdict(list)
    for m in models:
        by_mode[m["mode"]].append(m)
    for mode_list in by_mode.values():
        mode_list.sort(key=lambda x: x["blendedPer1M"])

    for m in models:
        m["cheaperAlternatives"] = cheaper_alternatives(m, by_mode[m["mode"]])

    # Build provider aggregates
    prov_groups: dict[str, list[dict]] = defaultdict(list)
    for m in models:
        prov_groups[m["provider"]].append(m)

    providers = []
    for prov_key, items in prov_groups.items():
        chat_items = [x for x in items if x["mode"] in ("chat", "responses") and x["blendedPer1M"] > 0]
        cheapest = min(chat_items, key=lambda x: x["blendedPer1M"]) if chat_items else items[0]
        max_ctx = max((x["maxInputTokens"] for x in items), default=0)
        providers.append(
            {
                "slug": slugify(prov_key),
                "provider": prov_key,
                "label": PROVIDER_META[prov_key]["label"],
                "website": PROVIDER_META[prov_key]["website"],
                "modelCount": len(items),
                "cheapestModel": {"slug": cheapest["slug"], "name": cheapest["name"], "blendedPer1M": cheapest["blendedPer1M"]},
                "maxContextTokens": max_ctx,
            }
        )
    providers.sort(key=lambda p: provider_rank.get(p["provider"], 99))

    # Build high-intent head-to-head comparisons across flagship & budget tiers
    top_chat = [
        m for m in models
        if m["mode"] in ("chat", "responses")
        and m["provider"] in ("openai", "anthropic", "gemini", "deepseek", "xai", "mistral", "groq")
        and m["inputPer1M"] > 0
        and m["outputPer1M"] > 0
    ]
    # Featured models for head-to-heads: newest version of each family first, up to
    # COMPARE_PER_PROVIDER per provider, skipping audio/preview/dated snapshots
    niche = re.compile(r"audio|realtime|transcri|tts|search|preview|latest|\bexp\b|\(\d{4}-|guard|image|embed|codex|instruct-\d|\blaw\b|health|financ|legal|medic", re.I)

    def version(m: dict) -> float:
        # "4.5" in "Claude Opus 4.5", not "14" in "14B" (a size, not a version)
        hit = re.search(r"(?<![\d.])(\d{1,2}(?:\.\d{1,2})?)(?![\d.])(?!\s*[bB]\b)", m["name"])
        return float(hit.group(1)) if hit else 0.0

    top_chat = [m for m in top_chat if not niche.search(m["name"]) and not niche.search(m["slug"])]
    top_chat.sort(key=lambda m: (provider_rank.get(m["provider"], 99), -version(m), len(m["name"])))
    featured_for_compare: list[dict] = []
    per_prov_count: dict[str, int] = defaultdict(int)
    for m in top_chat:
        if per_prov_count[m["provider"]] >= COMPARE_PER_PROVIDER:
            continue
        featured_for_compare.append(m)
        per_prov_count[m["provider"]] += 1
        if len(featured_for_compare) >= COMPARE_MODELS:
            break

    comparisons = []
    seen_pairs: set[tuple[str, str]] = set()
    for i, a in enumerate(featured_for_compare):
        for b in featured_for_compare[i + 1 :]:
            pair_sorted = tuple(sorted([a["slug"], b["slug"]]))
            if pair_sorted in seen_pairs:
                continue
            seen_pairs.add(pair_sorted)
            first, second = (a, b) if a["slug"] < b["slug"] else (b, a)
            comparisons.append(
                {
                    "slug": f"{first['slug']}-vs-{second['slug']}",
                    "title": f"{first['name']} vs {second['name']}",
                    "modelA": first["slug"],
                    "modelB": second["slug"],
                }
            )

    return models, providers, comparisons


HTTP_GUIDANCE = {
    "1xx": ("Informational", False, "Protocol-level interim response before the final HTTP payload."),
    "2xx": ("Success", False, "The request was received, understood, and accepted cleanly."),
    "3xx": ("Redirection", False, "Client action or redirect resolution is required to complete the request."),
    "4xx": ("Client Error", False, "Check request payload, auth headers, rate limits, or target URL before retrying."),
    "5xx": ("Server Error", True, "Transient upstream/origin failure; retry with exponential backoff and inspect server logs."),
}

HTTP_SPECIFIC_FIXES = {
    400: ("Malformed JSON, missing required parameter, or invalid header syntax.", "Validate request schema and Content-Type header before sending."),
    401: ("Missing, expired, or invalid authentication token / API key.", "Refresh the Bearer token or verify API key environment variables."),
    403: ("Authenticated identity lacks permission, or WAF/CORS policy blocked the request.", "Verify IAM/RBAC scopes, IP allowlists, and Origin headers."),
    404: ("Endpoint path or resource ID does not exist.", "Confirm base URL, API version prefix, and resource identifier."),
    408: ("Client took too long to transmit the complete request.", "Increase client timeout or stream smaller request chunks."),
    409: ("Resource state conflict (duplicate unique key or optimistic lock mismatch).", "Fetch latest entity version/ETag or handle idempotency keys."),
    413: ("Request payload exceeds server or reverse-proxy body size limit.", "Compress payload, paginate batch requests, or raise client_max_body_size."),
    422: ("Syntax is valid JSON/XML, but semantic validation rules failed.", "Inspect field-level validation error details in the response body."),
    429: ("Rate limit or token-per-minute (TPM) quota exceeded.", "Honor Retry-After header and implement jittered exponential backoff."),
    500: ("Unhandled exception in upstream application server.", "Inspect application stack traces and add defensive error handling."),
    502: ("Reverse proxy or API gateway received an invalid response from upstream.", "Verify upstream process health, port binding, and keep-alive timeouts."),
    503: ("Upstream service overloaded or undergoing maintenance.", "Retry with exponential backoff; enable circuit breaking and health checks."),
    504: ("Gateway timed out waiting for upstream server response.", "Optimize slow database/LLM calls, stream responses, or raise proxy read timeout."),
}


def normalize_http_codes(raw_list: list[dict]) -> list[dict]:
    """Enrich HTTP status codes from prettymuchbryce/http-status-codes."""
    results = []
    for item in sorted(raw_list, key=lambda x: int(x.get("code", 0))):
        code = int(item["code"])
        category_key = f"{code // 100}xx"
        category, retryable, default_fix = HTTP_GUIDANCE.get(category_key, ("Other", False, "Inspect RFC specification."))
        if code in (408, 429):
            retryable = True
        specific = HTTP_SPECIFIC_FIXES.get(code)
        cause = specific[0] if specific else item.get("description", "").strip()
        fix = specific[1] if specific else default_fix
        results.append(
            {
                "code": code,
                "slug": str(code),
                "phrase": item.get("phrase", ""),
                "constant": item.get("constant", ""),
                "category": category_key,
                "categoryLabel": category,
                "retryable": retryable,
                "description": item.get("description", "").strip().strip('"'),
                "commonCause": cause,
                "recommendedFix": fix,
                "isDeprecated": bool(item.get("isDeprecated", False)),
                "specTitle": (item.get("spec_title") or "").strip('"'),
                "specHref": item.get("spec_href") or "",
            }
        )
    return results


PG_CLASS_FIXES = {
    "08": "Verify PostgreSQL host, port, SSL mode, pg_hba.conf, and connection pool saturation.",
    "22": "Sanitize input types, check numeric/date bounds, and guard against division by zero or invalid UTF-8.",
    "23": "Handle unique/foreign-key/not-null constraints cleanly (use INSERT ... ON CONFLICT DO UPDATE or pre-validate).",
    "25": "Ensure commands run inside a valid non-aborted transaction block (ROLLBACK after errors).",
    "28": "Verify role password, SCRAM/MD5 auth config in pg_hba.conf, and database privileges.",
    "40": "Deadlock or serialization failure: wrap transactions in an automatic retry loop with jitter.",
    "42": "Fix SQL syntax, missing table/column names, ambiguous references, or GRANT permissions.",
    "53": "Increase work_mem/disk space, raise max_connections via PgBouncer, or optimize memory-heavy queries.",
    "54": "Reduce query complexity, tuple width, or index key size to stay within PostgreSQL engine limits.",
    "55": "Wait for conflicting lock/object state or avoid mutating objects currently in use.",
    "57": "Handle statement_timeout, admin shutdown, or recovery conflicts gracefully with reconnect logic.",
}


def parse_postgres_errcodes(errcodes_text: str) -> list[dict]:
    """Parse official PostgreSQL errcodes.txt into structured error diagnostics."""
    results = []
    seen_codes: set[str] = set()
    current_class = "00"
    current_class_name = "Successful Completion"
    severity_map = {"E": "Error", "W": "Warning", "S": "Success"}

    for raw_line in errcodes_text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        sec_match = re.match(r"^Section:\s+Class\s+([0-9A-Z]{2})\s+-\s+(.+)$", line)
        if sec_match:
            current_class = sec_match.group(1)
            current_class_name = sec_match.group(2).strip()
            continue

        parts = line.split()
        if len(parts) < 3:
            continue
        sqlstate, sev_code, macro = parts[0], parts[1], parts[2]
        if not re.match(r"^[0-9A-Z]{5}$", sqlstate):
            continue
        if sqlstate in seen_codes:
            continue
        seen_codes.add(sqlstate)
        cond_name = parts[3] if len(parts) > 3 else macro.replace("ERRCODE_", "").lower()
        readable_name = cond_name.replace("_", " ").title()
        results.append(
            {
                "code": sqlstate,
                "slug": sqlstate.lower(),
                "classCode": current_class,
                "className": current_class_name,
                "severity": severity_map.get(sev_code, "Error"),
                "macro": macro,
                "conditionName": cond_name,
                "title": readable_name,
                "recommendedFix": PG_CLASS_FIXES.get(
                    current_class,
                    "Inspect PostgreSQL server logs, query plan (EXPLAIN ANALYZE), and transaction context.",
                ),
            }
        )
    return results


EXIT_CODES = [
    {"code": 0, "slug": "0", "name": "EXIT_SUCCESS", "signal": None, "summary": "Command completed cleanly without errors.", "cause": "Process exited normally via return 0 / sys.exit(0).", "fix": "No action needed."},
    {"code": 1, "slug": "1", "name": "Catchall General Error", "signal": None, "summary": "Generic failure returned by CLI tools, scripts, or Node/Python exceptions.", "cause": "Uncaught exception, failed assertion, syntax error, or permission denied.", "fix": "Inspect stderr logs and run the command with verbose/debug flags."},
    {"code": 2, "slug": "2", "name": "Misuse of Shell Builtin / Invalid Arguments", "signal": None, "summary": "Invalid CLI flag, missing operand, or bash syntax error.", "cause": "Unsupported CLI option passed to bash/getopt/argparse.", "fix": "Check `--help` output and verify quoting of arguments and paths."},
    {"code": 126, "slug": "126", "name": "Command Cannot Execute", "signal": None, "summary": "Found the binary/script, but it is not executable.", "cause": "Missing `+x` permission or wrong binary architecture (e.g. ARM vs x86_64).", "fix": "Run `chmod +x <script>` or verify container architecture (`uname -m`)."},
    {"code": 127, "slug": "127", "name": "Command Not Found", "signal": None, "summary": "Executable could not be located in `$PATH`.", "cause": "Tool is not installed, `$PATH` is misconfigured, or CRLF line endings in shebang.", "fix": "Install package, verify `which <cmd>`, and convert CRLF to LF (`dos2unix`)."},
    {"code": 128, "slug": "128", "name": "Invalid Exit Argument", "signal": None, "summary": "Exit called with a non-integer or out-of-range status.", "cause": "Script invoked `exit -1` or `exit 3.14` instead of an integer 0-255.", "fix": "Pass an integer 0-255 to `exit`."},
    {"code": 129, "slug": "129", "name": "SIGHUP (128 + 1)", "signal": "SIGHUP (1)", "summary": "Terminal hangup or configuration reload signal terminated process.", "cause": "SSH session disconnected or parent terminal closed without `nohup`/tmux.", "fix": "Run long-lived processes under systemd, Docker, tmux, or `nohup`."},
    {"code": 130, "slug": "130", "name": "SIGINT (128 + 2)", "signal": "SIGINT (2)", "summary": "Process interrupted by user (Ctrl+C) or CI cancellation.", "cause": "Interactive Ctrl+C or orchestrator sent SIGINT.", "fix": "Expected during manual cancel; add SIGINT trap for graceful cleanup."},
    {"code": 132, "slug": "132", "name": "SIGILL (128 + 4)", "signal": "SIGILL (4)", "summary": "Illegal CPU instruction encountered.", "cause": "Binary compiled with AVX/AVX2/NEON instructions unsupported by host CPU.", "fix": "Rebuild for target CPU architecture or disable incompatible compiler flags."},
    {"code": 134, "slug": "134", "name": "SIGABRT (128 + 6)", "signal": "SIGABRT (6)", "summary": "Process aborted itself due to fatal assertion or heap corruption.", "cause": "Node.js out-of-heap (`CALL_AND_RETRY_LAST`), C/C++ `abort()`, or Go panic.", "fix": "Increase Node `--max-old-space-size` or inspect core dump / fatal assertion log."},
    {"code": 137, "slug": "137", "name": "SIGKILL / OOMKilled (128 + 9)", "signal": "SIGKILL (9)", "summary": "Process forcefully killed by kernel OOM killer or `kill -9`.", "cause": "Container exceeded memory cgroup limit (`OOMKilled` in Kubernetes/Docker) or CI timeout.", "fix": "Increase container memory limit, stream large files instead of buffering, or fix memory leaks."},
    {"code": 139, "slug": "139", "name": "SIGSEGV Segmentation Fault (128 + 11)", "signal": "SIGSEGV (11)", "summary": "Invalid memory access (null pointer dereference or stack overflow).", "cause": "Bug in native C/C++/Rust extension, corrupted shared library, or infinite recursion.", "fix": "Reproduce with sanitizers/gdb, update native dependencies, or check ulimit stack size."},
    {"code": 141, "slug": "141", "name": "SIGPIPE Broken Pipe (128 + 13)", "signal": "SIGPIPE (13)", "summary": "Process wrote to a pipe whose reader already closed.", "cause": "Piping output to `head`/`grep -q` with `set -o pipefail` enabled.", "fix": "Handle EPIPE cleanly or avoid `pipefail` when early pipe closure is expected."},
    {"code": 143, "slug": "143", "name": "SIGTERM Graceful Termination (128 + 15)", "signal": "SIGTERM (15)", "summary": "Orchestrator requested process shutdown (Docker stop / K8s pod eviction).", "cause": "Container stop, rolling deployment, or spot instance preemption.", "fix": "Trap SIGTERM to drain in-flight HTTP requests and close DB pools within grace period."},
    {"code": 255, "slug": "255", "name": "Exit Status Out of Range / SSH Failure", "signal": None, "summary": "SSH connection failed or script exited with -1 wrapped to 255.", "cause": "SSH authentication/network failure or `exit(-1)` wrapped modulo 256.", "fix": "Check SSH keys/host reachability (`ssh -vvv`) or fix negative exit codes."},
]


def _same_price(a: float, b: float) -> bool:
    return abs(a - b) <= max(1e-9, abs(a) * 1e-6)


def update_price_history(prev: dict | None, models: list[dict], today: str) -> tuple[dict, list[dict]]:
    """Fold today's model prices into the price history.

    Returns (history, events). With no previous history the call records a
    baseline and emits no events, so a first sync never floods the feed.
    Events: "price" (input or output rate changed), "new" (first time seen),
    "removed" (was listed yesterday, gone today). New/removed are only reported
    for first-party providers. Price moves of 80%+ carry
    review=True so the daily console holds them for a human look.
    """
    baseline = prev is None
    prev = prev or {}
    series: dict[str, list[list]] = {k: [list(p) for p in v] for k, v in (prev.get("series") or {}).items()}
    names: dict[str, dict] = dict(prev.get("meta") or {})
    prev_active = set(prev.get("active") or [])
    events: list[dict] = []
    current = {m["slug"]: m for m in models}

    for slug, m in current.items():
        names[slug] = {"name": m["name"], "providerLabel": m["providerLabel"], "provider": m["provider"]}
        point = [today, m["inputPer1M"], m["outputPer1M"]]
        hist = series.get(slug)
        if not hist:
            series[slug] = [point]
            if not baseline and m["provider"] in FIRST_PARTY:
                events.append({"date": today, "type": "new", "slug": slug, "name": m["name"],
                               "provider": m["provider"], "providerLabel": m["providerLabel"],
                               "inputNew": m["inputPer1M"], "outputNew": m["outputPer1M"]})
            continue
        last = hist[-1]
        if _same_price(last[1], m["inputPer1M"]) and _same_price(last[2], m["outputPer1M"]):
            continue
        if last[0] == today:
            hist[-1] = point
        else:
            hist.append(point)
        old_blend = last[1] * 0.75 + last[2] * 0.25
        new_blend = m["inputPer1M"] * 0.75 + m["outputPer1M"] * 0.25
        pct = round((new_blend - old_blend) / old_blend * 100, 1) if old_blend > 0 else 0.0
        # Sub-1% moves are rounding noise in the source data: keep them in history, don't announce
        if not baseline and abs(pct) >= 1:
            events.append({"date": today, "type": "price", "slug": slug, "name": m["name"],
                           "provider": m["provider"], "providerLabel": m["providerLabel"],
                           "inputOld": last[1], "inputNew": m["inputPer1M"],
                           "outputOld": last[2], "outputNew": m["outputPer1M"],
                           "changePct": pct, "review": abs(pct) >= 80})

    if not baseline:
        for slug in sorted(prev_active - set(current)):
            meta = names.get(slug, {"name": slug, "providerLabel": "", "provider": ""})
            # Open-weight hosts rotate checkpoints in and out of our per-host cap; only
            # first-party launches and retirements are news
            if meta.get("provider") not in FIRST_PARTY:
                continue
            events.append({"date": today, "type": "removed", "slug": slug, **meta})

    history = {
        "startedAt": prev.get("startedAt") or today,
        "updatedAt": today,
        "active": sorted(current),
        "series": dict(sorted(series.items())),
        "meta": dict(sorted(names.items())),
    }
    return history, events


def merge_events(prev_events: list[dict], new_events: list[dict], limit: int = HISTORY_EVENT_LIMIT) -> list[dict]:
    """Newest first, de-duplicated on (date, type, slug), capped."""
    seen: set[tuple] = set()
    out: list[dict] = []
    for e in list(new_events) + list(prev_events):
        key = (e.get("date"), e.get("type"), e.get("slug"))
        if key in seen:
            continue
        seen.add(key)
        out.append(e)
    out.sort(key=lambda e: e.get("date", ""), reverse=True)
    return out[:limit]


def read_json(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


TOOL_SLUGS = ["token-calculator", "json-yaml-csv", "cron-builder", "jwt-decoder", "regex-tester", "http-curl-builder"]


TIMESTAMP_KEYS = {"syncedAt", "updatedAt"}


def _strip_timestamps(value: object) -> object:
    if isinstance(value, dict):
        return {k: _strip_timestamps(v) for k, v in value.items() if k not in TIMESTAMP_KEYS}
    if isinstance(value, list):
        return [_strip_timestamps(v) for v in value]
    return value


def content_fingerprint() -> str:
    """Hash of every generated and history file, ignoring sync timestamps."""
    digest = hashlib.sha256()
    for folder in (GENERATED_DIR, HISTORY_DIR):
        for path in sorted(folder.glob("*.json")):
            if path.name == "stats.json":
                continue
            digest.update(path.name.encode())
            digest.update(json.dumps(_strip_timestamps(read_json(path)), sort_keys=True).encode())
    return digest.hexdigest()


def write_json(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync open-source datasets into src/data/generated.")
    parser.add_argument("--offline", action="store_true", help="Use cached raw files instead of network requests.")
    args = parser.parse_args()

    today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    litellm_raw = json.loads(fetch_text(SOURCES["litellm"], DATA_RAW_DIR / "litellm_prices.json", args.offline))
    http_raw = json.loads(fetch_text(SOURCES["http_codes"], DATA_RAW_DIR / "http_codes.json", args.offline))
    pg_raw = fetch_text(SOURCES["pg_errcodes"], DATA_RAW_DIR / "pg_errcodes.txt", args.offline)
    node_raw = fetch_text(SOURCES["node_errors"], DATA_RAW_DIR / "node_errors.md", args.offline)
    before = content_fingerprint()

    models, providers, comparisons = normalize_models(litellm_raw, today_iso)
    http_errors = normalize_http_codes(http_raw)
    pg_errors = parse_postgres_errcodes(pg_raw)
    node_errors = parse_node_errors(node_raw)

    write_json(GENERATED_DIR / "models.json", models)
    write_json(GENERATED_DIR / "providers.json", providers)
    write_json(GENERATED_DIR / "comparisons.json", comparisons)
    write_json(GENERATED_DIR / "http_errors.json", http_errors)
    write_json(GENERATED_DIR / "pg_errors.json", pg_errors)
    write_json(GENERATED_DIR / "exit_codes.json", EXIT_CODES)
    write_json(GENERATED_DIR / "node_errors.json", node_errors)

    prev_history = read_json(HISTORY_DIR / "prices.json")
    history, events = update_price_history(prev_history, models, today_iso)
    prev_changes = read_json(HISTORY_DIR / "changes.json", {"events": []})
    changes = {"updatedAt": today_iso, "events": merge_events(prev_changes.get("events", []), events)}
    write_json(HISTORY_DIR / "prices.json", history)
    write_json(HISTORY_DIR / "changes.json", changes)

    stats = {
        "syncedAt": datetime.now(timezone.utc).isoformat(),
        "counts": {
            "models": len(models),
            "providers": len(providers),
            "comparisons": len(comparisons),
            "httpErrors": len(http_errors),
            "pgErrors": len(pg_errors),
            "exitCodes": len(EXIT_CODES),
            "nodeErrors": len(node_errors),
            "tools": len(TOOL_SLUGS),
            "priceEventsToday": len(events),
            "totalProgrammaticPages": len(models) + len(providers) + len(comparisons) + len(http_errors) + len(pg_errors) + len(EXIT_CODES) + len(node_errors) + len(TOOL_SLUGS),
        },
        "sources": [
            {"name": "BerriAI/litellm", "license": "MIT", "url": "https://github.com/BerriAI/litellm"},
            {"name": "prettymuchbryce/http-status-codes", "license": "MIT", "url": "https://github.com/prettymuchbryce/http-status-codes"},
            {"name": "postgres/postgres errcodes.txt", "license": "PostgreSQL License", "url": "https://github.com/postgres/postgres"},
            {"name": "nodejs/node doc/api/errors.md", "license": "MIT", "url": "https://github.com/nodejs/node"},
        ],
    }
    write_json(GENERATED_DIR / "stats.json", stats)

    # Tell the daily job whether anything a reader would see changed, so quiet days
    # can skip the build and deploy (timestamps alone don't count)
    changed = content_fingerprint() != before
    stats["counts"]["contentChanged"] = changed
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as fh:
            fh.write(f"changed={'true' if changed else 'false'}\n")
    print(json.dumps(stats["counts"], indent=2))


if __name__ == "__main__":
    main()
