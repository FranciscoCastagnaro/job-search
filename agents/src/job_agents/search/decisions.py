"""What the person decided about the jobs that were found.

The file is data/private/found/decisions.csv: job_id,decision,reason. The decision is yes, no or
applied. The next searches read it, so they learn from the reasons.
"""

import csv
from dataclasses import dataclass
from pathlib import Path

DECISIONS = ("yes", "no", "applied")
MOST_RECENT = 40


@dataclass(frozen=True)
class Decision:
    decision: str
    reason: str


def read_decisions(found_dir: Path) -> dict[str, Decision]:
    path = found_dir / "decisions.csv"
    if not path.exists():
        return {}
    decisions = {}
    with path.open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            decision = (row["decision"] or "").strip().lower()
            if decision and decision not in DECISIONS:
                raise ValueError(f"{path.name}: job {row['job_id']} has decision {decision!r}")
            if decision:
                reason = (row["reason"] or "").strip()
                decisions[row["job_id"].strip()] = Decision(decision, reason)
    return decisions


def describe_decisions(found: list[dict], decisions: dict[str, Decision]) -> str:
    """Say in words what they thought of earlier jobs."""
    titles = {job["id"]: f"{job['title']} ({job['company'] or '?'})" for job in found}
    lines = [
        f"- {'Rejected' if item.decision == 'no' else 'Liked'} {titles[job_id]}: "
        f"{item.reason or 'no reason given'}"
        for job_id, item in decisions.items()
        if job_id in titles
    ]
    return "\n".join(lines[-MOST_RECENT:])
