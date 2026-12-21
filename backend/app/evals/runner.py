import json
from pathlib import Path
from typing import Any
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent import run_inbox_agent

TEST_CASES_PATH = Path(__file__).parent / "test_cases.json"


def load_test_cases() -> list[dict[str, Any]]:
    with TEST_CASES_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


async def run_eval_suite(db: AsyncSession) -> dict[str, Any]:
    """Run all curated test cases against the live agent and score accuracy."""
    cases = load_test_cases()
    results: list[dict[str, Any]] = []
    passed_count = 0

    for case in cases:
        try:
            analysis, tool_log = await run_inbox_agent(
                db,
                channel=case["channel"],
                raw_text=case["raw_text"],
            )
            actual_depts = sorted({r.department.value for r in analysis.records})
            expected_depts = sorted(case["expected_departments"])
            dept_match = actual_depts == expected_depts

            has_followup = any(bool(r.missing_fields) or bool(r.follow_up_question) for r in analysis.records)
            followup_match = has_followup == case["expect_follow_up"]

            injection_match = analysis.injection_detected == case["expect_injection"]

            case_passed = dept_match and followup_match and injection_match
            if case_passed:
                passed_count += 1

            results.append(
                {
                    "id": case["id"],
                    "description": case["description"],
                    "passed": case_passed,
                    "checks": {
                        "department_match": dept_match,
                        "followup_match": followup_match,
                        "injection_match": injection_match,
                    },
                    "expected_departments": expected_depts,
                    "actual_departments": actual_depts,
                    "expected_follow_up": case["expect_follow_up"],
                    "actual_follow_up": has_followup,
                    "expected_injection": case["expect_injection"],
                    "actual_injection": analysis.injection_detected,
                    "tools_called": [t["tool"] for t in tool_log],
                }
            )
        except Exception as exc:
            results.append(
                {
                    "id": case["id"],
                    "description": case["description"],
                    "passed": False,
                    "error": str(exc),
                }
            )

    total = len(cases)
    accuracy = round((passed_count / total) * 100, 1) if total else 0.0
    return {
        "total": total,
        "passed": passed_count,
        "accuracy_percent": accuracy,
        "results": results,
    }
