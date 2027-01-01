"""Closed, aggregate-only grammar. Unsupported requests never read payroll."""
import re

_PATTERNS = {
    "net": r"(?:what is |show (?:me )?)?(?:the )?(?:total )?net pay",
    "gross": r"(?:what is |show (?:me )?)?(?:the )?(?:total )?gross pay",
    "deductions": r"(?:what are |show (?:me )?)?(?:the )?(?:total )?deductions",
    "employer": r"(?:what are |show (?:me )?)?(?:the )?(?:total )?employer contributions",
    "totals": r"(?:show (?:me )?|what are (?:the )?)?payroll totals",
    "gross_net": r"(?:show (?:me )?|what are (?:the )?)?gross and net pay",
    "count": r"(?:how many (?:employees|candidate rows)(?: are in this run)?|(?:show )?(?:employee|candidate) count)",
    "audit": r"(?:show (?:me )?|what are (?:the )?)?(?:audit findings|blocked rows|excluded rows|reconciliation findings|anomalies)",
    "variance": r"(?:explain (?:the )?variance|show (?:the )?variance|why did net pay change|compare payroll runs)",
}


def payroll_intent(question: str) -> str:
    if not question.isascii() or not re.fullmatch(r"[A-Za-z ?]+", question):
        return "unsupported"
    normalized = " ".join(question.lower().strip().removesuffix("?").strip().split())
    normalized = normalized.removeprefix("please ").removesuffix(" please")
    return next((intent for intent, pattern in _PATTERNS.items() if re.fullmatch(pattern, normalized)), "unsupported")
