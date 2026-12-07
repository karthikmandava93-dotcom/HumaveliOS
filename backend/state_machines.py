from enum import Enum
from typing import Optional
from fastapi import HTTPException


class EmployeeStatus(str, Enum):
    ONBOARDING = "Onboarding"
    PROBATION = "Probation"
    ACTIVE = "Active"
    EXITED = "Exited"


EMPLOYEE_TRANSITIONS: dict[EmployeeStatus, set[EmployeeStatus]] = {
    EmployeeStatus.ONBOARDING: {
        EmployeeStatus.ONBOARDING,
        EmployeeStatus.PROBATION,
        EmployeeStatus.ACTIVE,
        EmployeeStatus.EXITED,
    },
    EmployeeStatus.PROBATION: {
        EmployeeStatus.PROBATION,
        EmployeeStatus.ACTIVE,
        EmployeeStatus.EXITED,
    },
    EmployeeStatus.ACTIVE: {
        EmployeeStatus.ACTIVE,
        EmployeeStatus.PROBATION,
        EmployeeStatus.EXITED,
    },
    EmployeeStatus.EXITED: {
        EmployeeStatus.EXITED,
    },
}


def normalize_employee_status(raw_status: str) -> EmployeeStatus:
    cleaned = (raw_status or "").strip()
    for member in EmployeeStatus:
        if member.value.lower() == cleaned.lower():
            return member
    allowed = ", ".join(m.value for m in EmployeeStatus)
    raise HTTPException(
        status_code=422,
        detail=f"Invalid employee status '{raw_status}'. Must be one of: {allowed}",
    )


def validate_employee_transition(current_status: str, next_status: str) -> EmployeeStatus:
    curr = normalize_employee_status(current_status)
    nxt = normalize_employee_status(next_status)
    if nxt not in EMPLOYEE_TRANSITIONS[curr]:
        raise HTTPException(
            status_code=409,
            detail=f"Invalid employee status transition: '{curr.value}' -> '{nxt.value}'",
        )
    return nxt


def validate_nullable_performance_score(score: Optional[int]) -> Optional[int]:
    """Allow None for unrated/new hires; enforce 0..100 when provided (HV-04)."""
    if score is None:
        return None
    if not isinstance(score, int) or isinstance(score, bool) or score < 0 or score > 100:
        raise HTTPException(
            status_code=422,
            detail="performance_score must be null or an integer between 0 and 100",
        )
    return score


class FrictionStatus(str, Enum):
    OPEN = "Open"
    INVESTIGATING = "Investigating"
    ACTIONED = "Actioned"
    RESOLVED = "Resolved"
    DISMISSED = "Dismissed"


FRICTION_TRANSITIONS: dict[FrictionStatus, set[FrictionStatus]] = {
    FrictionStatus.OPEN: {
        FrictionStatus.OPEN,
        FrictionStatus.INVESTIGATING,
        FrictionStatus.ACTIONED,
        FrictionStatus.DISMISSED,
    },
    FrictionStatus.INVESTIGATING: {
        FrictionStatus.INVESTIGATING,
        FrictionStatus.ACTIONED,
        FrictionStatus.RESOLVED,
        FrictionStatus.DISMISSED,
    },
    FrictionStatus.ACTIONED: {
        FrictionStatus.ACTIONED,
        FrictionStatus.RESOLVED,
        FrictionStatus.INVESTIGATING,
    },
    FrictionStatus.RESOLVED: {
        FrictionStatus.RESOLVED,
    },
    FrictionStatus.DISMISSED: {
        FrictionStatus.DISMISSED,
    },
}


def normalize_friction_status(raw_status: str) -> FrictionStatus:
    cleaned = (raw_status or "").strip()
    for member in FrictionStatus:
        if member.value.lower() == cleaned.lower():
            return member
    allowed = ", ".join(m.value for m in FrictionStatus)
    raise HTTPException(
        status_code=422,
        detail=f"Invalid Friction Radar status '{raw_status}'. Must be one of: {allowed}",
    )


def validate_friction_transition(
    current_status: str,
    next_status: str,
    resolution_note: Optional[str] = None,
) -> FrictionStatus:
    curr = normalize_friction_status(current_status)
    nxt = normalize_friction_status(next_status)
    if nxt not in FRICTION_TRANSITIONS[curr]:
        raise HTTPException(
            status_code=409,
            detail=f"Invalid Friction Radar transition: '{curr.value}' -> '{nxt.value}'",
        )
    if nxt in {FrictionStatus.RESOLVED, FrictionStatus.DISMISSED} and not (resolution_note or "").strip():
        raise HTTPException(
            status_code=422,
            detail=f"Resolution note is required when moving a signal to '{nxt.value}'",
        )
    return nxt
