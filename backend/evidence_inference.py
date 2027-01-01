"""Opt-in, provider-neutral evidence emphasis contract; no transport or credentials.

Only enumerated, per-request aliases and categorical features enter this
interface. No employee IDs, names, feedback, free-text prompts or money amounts.
A caller must supply an explicitly approved provider at the composition root.
Model output can reorder deterministic evidence references only; it cannot generate prose,
ratings, recommendations, queries, SQL or actions.
"""
from dataclasses import dataclass
from typing import Annotated, Literal, Protocol
from pydantic import BaseModel, ConfigDict, Field, ValidationError

Purpose = Literal["review_evidence", "okr_health", "payroll_audit"]
Signal = Literal["observed", "stable", "increase", "decrease", "target_changed",
                 "reported_gap", "blocked", "missing", "variance", "reconciliation", "negative_amount"]


class Selection(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    selected_aliases: list[Annotated[str, Field(pattern=r"^E(?:[1-9]|10)$", max_length=3)]] = Field(min_length=1, max_length=10)


class EvidenceProvider(Protocol):
    def select(self, request: dict) -> object: ...


@dataclass(frozen=True)
class EvidenceFeature:
    signal: Signal
    # Only explicit bounded categorical information; no free text or identity.
    needs_review: bool


@dataclass(frozen=True)
class EvidenceSelection:
    indices: tuple[int, ...]
    mode: str
    reason: str


_PURPOSES = {"review_evidence", "okr_health", "payroll_audit"}
_SIGNALS = {"observed","stable","increase","decrease","target_changed","reported_gap",
            "blocked","missing","variance","reconciliation","negative_amount"}


def select_evidence(purpose: Purpose, features: tuple[EvidenceFeature, ...], *,
                    provider: EvidenceProvider | None = None, approved: bool = False) -> EvidenceSelection:
    """Validate before any provider invocation; fail closed to deterministic order."""
    if not isinstance(purpose,str) or purpose not in _PURPOSES or not isinstance(features, tuple) or len(features)>100:
        raise ValueError("Unsupported evidence selection input")
    if any(not isinstance(x,EvidenceFeature) or not isinstance(x.signal,str) or x.signal not in _SIGNALS or type(x.needs_review) is not bool for x in features):
        raise ValueError("Unsupported evidence feature")
    order=tuple(sorted(range(len(features)), key=lambda i:(not features[i].needs_review,i))[:10])
    if not features:
        return EvidenceSelection((), "rules_v2", "no_evidence")
    if approved is not True or provider is None:
        return EvidenceSelection(order,"rules_v2","provider_not_enabled")
    # Send only the already bounded deterministic priority set. A model may reorder, never omit mandatory evidence.
    aliases={f"E{j+1}":i for j,i in enumerate(order)}
    request={"schema_version":1,"purpose":purpose,"items":[
        {"alias":alias,"signal":features[i].signal,"needs_review":features[i].needs_review}
        for alias,i in aliases.items()]}
    try:
        response=provider.select(request)
        if type(response) is not dict or set(response) != {"selected_aliases"}:
            raise ValueError("Unexpected provider envelope")
        selected=Selection.model_validate(response).selected_aliases
        if len(selected)!=len(aliases) or set(selected)!=set(aliases):
            return EvidenceSelection(order,"rules_v2","invalid_provider_output")
        return EvidenceSelection(tuple(aliases[x] for x in selected),"model_assisted_v1","validated_evidence_selection")
    except (ValidationError, TypeError, ValueError, KeyError):
        return EvidenceSelection(order,"rules_v2","invalid_provider_output")
    except Exception:
        # Never log the response or exception: it could contain confidential data.
        return EvidenceSelection(order,"rules_v2","provider_unavailable")
