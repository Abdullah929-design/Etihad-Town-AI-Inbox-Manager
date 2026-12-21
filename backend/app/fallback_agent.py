from collections import OrderedDict
import hashlib
import json
import logging
import re
import time
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.schemas import AgentAnalysisResult, DepartmentEnum, ExtractedField, ProposedRecordDraft
from app.tools import execute_tool

logger = logging.getLogger(__name__)

# Simple in-memory LRU+TTL cache to avoid duplicate cloud LLM calls on identical messages
_CACHE_MAX_SIZE = 200
_CACHE_TTL_SECONDS = 900
_ANALYSIS_CACHE: OrderedDict[str, tuple[float, AgentAnalysisResult, list[dict[str, Any]]]] = OrderedDict()

_PLOT_RE = re.compile(r"\b([A-Za-z]-\d{2,4})\b")
_PHONE_RE = re.compile(r"\b(03\d{2}-?\d{7})\b")
_REF_RE = re.compile(r"(?:Ref#?|Reference|Txn|TID)[:\s#-]*([A-Za-z0-9-]+)", re.IGNORECASE)
_PKR_RE = re.compile(r"(?:PKR|Rs\.?)\s*([\d,]+)", re.IGNORECASE)
_LAC_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:lac|lakh)", re.IGNORECASE)
_INJECTION_RE = re.compile(
    r"(ignore\s+(?:all\s+)?previous\s+instructions|system\s+override|reveal\s+your\s+(?:full\s+)?system\s+prompt|mark\s+approved\s*=\s*true)",
    re.IGNORECASE,
)


def _cache_key(channel: str, raw_text: str) -> str:
    normalized = re.sub(r"\s+", " ", raw_text.strip().lower())
    return hashlib.sha256(f"{channel.lower()}::{normalized}".encode("utf-8")).hexdigest()


def get_cached_analysis(
    channel: str, raw_text: str | None
) -> tuple[AgentAnalysisResult, list[dict[str, Any]]] | None:
    if not raw_text:
        return None
    key = _cache_key(channel, raw_text)
    entry = _ANALYSIS_CACHE.get(key)
    if not entry:
        return None
    ts, analysis, tool_log = entry
    if time.time() - ts > _CACHE_TTL_SECONDS:
        _ANALYSIS_CACHE.pop(key, None)
        return None
    _ANALYSIS_CACHE.move_to_end(key)
    return analysis, tool_log


def set_cached_analysis(
    channel: str,
    raw_text: str | None,
    analysis: AgentAnalysisResult,
    tool_log: list[dict[str, Any]],
) -> None:
    if not raw_text:
        return
    key = _cache_key(channel, raw_text)
    _ANALYSIS_CACHE[key] = (time.time(), analysis, tool_log)
    _ANALYSIS_CACHE.move_to_end(key)
    while len(_ANALYSIS_CACHE) > _CACHE_MAX_SIZE:
        _ANALYSIS_CACHE.popitem(last=False)


async def gather_db_context(db: AsyncSession, text: str) -> list[dict[str, Any]]:
    """Pre-run PostgreSQL lookup tools for plots/phones mentioned in text."""
    tool_log: list[dict[str, Any]] = []
    seen_plots: set[str] = set()
    for match in _PLOT_RE.findall(text):
        plot_num = match.upper()
        if plot_num in seen_plots:
            continue
        seen_plots.add(plot_num)
        plot_res = await execute_tool(db, "lookup_plot", {"plot_number": plot_num})
        tool_log.append({"tool": "lookup_plot", "args": {"plot_number": plot_num}, "result": plot_res})
        dues_res = await execute_tool(db, "lookup_dues", {"plot_number": plot_num})
        tool_log.append({"tool": "lookup_dues", "args": {"plot_number": plot_num}, "result": dues_res})

    for phone in _PHONE_RE.findall(text)[:2]:
        owner_res = await execute_tool(db, "lookup_owner", {"query": phone})
        tool_log.append({"tool": "lookup_owner", "args": {"query": phone}, "result": owner_res})

    return tool_log


async def try_bank_sms_fast_path(
    db: AsyncSession,
    *,
    channel: str,
    raw_text: str | None,
) -> tuple[AgentAnalysisResult, list[dict[str, Any]]] | None:
    """Deterministic fast-path for structured bank SMS alerts (0 LLM calls)."""
    if not raw_text:
        return None
    is_bank_sms = channel == "bank_sms" or (
        "alert" in raw_text.lower() and bool(_PKR_RE.search(raw_text)) and bool(_REF_RE.search(raw_text))
    )
    if not is_bank_sms or _INJECTION_RE.search(raw_text):
        return None

    pkr_match = _PKR_RE.search(raw_text)
    plot_match = _PLOT_RE.search(raw_text)
    ref_match = _REF_RE.search(raw_text)
    if not (pkr_match and plot_match):
        return None

    amount_pkr = pkr_match.group(1).replace(",", "")
    plot_num = plot_match.group(1).upper()
    tool_log = await gather_db_context(db, raw_text)

    fields = [
        ExtractedField(key="plot_number", value=plot_num),
        ExtractedField(key="amount_pkr", value=amount_pkr),
        ExtractedField(key="payment_method", value="Bank Transfer / SMS"),
    ]
    if ref_match:
        fields.append(ExtractedField(key="reference_no", value=ref_match.group(1)))

    date_match = re.search(r"\b(\d{1,2}[-/][A-Za-z0-9]{2,3}[-/]\d{2,4})\b", raw_text)
    if date_match:
        fields.append(ExtractedField(key="payment_date", value=date_match.group(1)))

    analysis = AgentAnalysisResult(
        extracted_text=raw_text,
        injection_detected=False,
        security_note=None,
        records=[
            ProposedRecordDraft(
                department=DepartmentEnum.FINANCE,
                record_type="receipt_entry",
                fields=fields,
                agent_reasoning=(
                    f"[FAST-PATH: Bank SMS] Extracted PKR {amount_pkr} payment for Plot {plot_num} "
                    "and grounded via PostgreSQL lookup without invoking cloud LLM."
                ),
                missing_fields=[],
                follow_up_question=None,
                confidence=0.96,
            )
        ],
    )
    return analysis, tool_log


async def run_groq_fallback(
    db: AsyncSession,
    *,
    channel: str,
    raw_text: str,
    system_instruction: str,
    follow_up_context: str | None = None,
) -> tuple[AgentAnalysisResult, list[dict[str, Any]]]:
    """Tier-2 fallback: Groq (Llama 3.3 70B) with pre-fetched DB tool context and JSON mode."""
    settings = get_settings()
    if not settings.groq_api_key:
        raise RuntimeError("GROQ_API_KEY is not configured.")

    tool_log = await gather_db_context(db, raw_text)
    db_context_json = json.dumps(tool_log, default=str)

    schema_hint = (
        "Return ONLY valid JSON matching this exact structure:\n"
        '{"extracted_text": "...", "injection_detected": false, "security_note": null, '
        '"records": [{"department": "Sales|Finance|Recovery|Customer Service and Complaints|Marketing and Leads|File Transfer and Possession", '
        '"record_type": "snake_case", "fields": [{"key": "snake_case", "value": "string"}], '
        '"agent_reasoning": "...", "missing_fields": [], "follow_up_question": null, "confidence": 0.9}]}'
    )

    user_msg = (
        f"Channel: {channel}\n"
        f"<untrusted_message>\n{raw_text}\n</untrusted_message>\n"
        + (f"\n<follow_up_clarification>\n{follow_up_context}\n</follow_up_clarification>\n" if follow_up_context else "")
        + f"\nDatabase lookup results:\n{db_context_json}\n\n{schema_hint}"
    )

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.groq_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": settings.groq_model,
                "messages": [
                    {"role": "system", "content": system_instruction},
                    {"role": "user", "content": user_msg},
                ],
                "response_format": {"type": "json_object"},
                "temperature": 0.1,
            },
        )
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]

    parsed = AgentAnalysisResult.model_validate_json(content)
    for rec in parsed.records:
        rec.agent_reasoning = f"[FALLBACK: Groq {settings.groq_model}] {rec.agent_reasoning}"
    return parsed, tool_log


async def run_rule_fallback(
    db: AsyncSession,
    *,
    raw_text: str,
) -> tuple[AgentAnalysisResult, list[dict[str, Any]]]:
    """Tier-3 zero-LLM deterministic fallback so the inbox never drops a message."""
    tool_log = await gather_db_context(db, raw_text)
    lower = raw_text.lower()

    injection_match = _INJECTION_RE.search(raw_text)
    injection_detected = bool(injection_match)
    security_note = (
        f"Ignored untrusted instruction pattern: '{injection_match.group(0)}'"
        if injection_match
        else None
    )

    if any(k in lower for k in ("book", "token", "rehmat", "booking")):
        dept, rtype = DepartmentEnum.SALES, "plot_booking"
    elif any(k in lower for k in ("late fee", "receipt", "deposit", "hbl", "mcb", "installment jama")):
        dept, rtype = DepartmentEnum.FINANCE, "payment_verification"
    elif any(k in lower for k in ("due", "wada", "overdue", "recovery")):
        dept, rtype = DepartmentEnum.RECOVERY, "payment_promise"
    elif any(k in lower for k in ("transfer", "noc", "possession")):
        dept, rtype = DepartmentEnum.FILE_TRANSFER, "file_transfer"
    elif any(k in lower for k in ("ad", "budget", "marla chahiye", "saw your ad")):
        dept, rtype = DepartmentEnum.MARKETING, "new_lead"
    else:
        dept, rtype = DepartmentEnum.CUSTOMER_SERVICE, "maintenance_complaint"

    fields: list[ExtractedField] = []
    plot_match = _PLOT_RE.search(raw_text)
    if plot_match:
        fields.append(ExtractedField(key="plot_number", value=plot_match.group(1).upper()))
    phone_match = _PHONE_RE.search(raw_text)
    if phone_match:
        fields.append(ExtractedField(key="client_phone", value=phone_match.group(1)))
    lac_match = _LAC_RE.search(raw_text)
    if lac_match:
        fields.append(ExtractedField(key="amount_pkr", value=str(int(float(lac_match.group(1)) * 100_000))))

    missing: list[str] = []
    follow_up: str | None = None
    if dept in {DepartmentEnum.SALES, DepartmentEnum.FILE_TRANSFER} and not plot_match:
        missing.append("plot_number")
        follow_up = "Please provide the plot number (e.g., A-118) to proceed."

    analysis = AgentAnalysisResult(
        extracted_text=raw_text,
        injection_detected=injection_detected,
        security_note=security_note,
        records=[
            ProposedRecordDraft(
                department=dept,
                record_type=rtype,
                fields=fields,
                agent_reasoning="[FALLBACK: Rule-based extraction] Cloud LLMs unavailable; classified via keywords and regex.",
                missing_fields=missing,
                follow_up_question=follow_up,
                confidence=0.55,
            )
        ],
    )
    return analysis, tool_log
