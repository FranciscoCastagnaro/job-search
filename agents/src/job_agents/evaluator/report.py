"""Compare the evaluator with the ratings made by hand, and write a readable report."""

import csv
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

from job_agents.evaluator.rating import Rating
from job_agents.evaluator.schema import Evaluation

LEVELS = ("low", "medium", "high")
MARKS = {"full": "yes", "half": "half", "none": "NO"}


def read_ratings(path: Path) -> dict[str, str]:
    """Return {job_id: fit} for the jobs that were rated."""
    if not path.exists():
        return {}
    ratings = {}
    with path.open(encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            fit = (row["fit"] or "").strip().lower()
            if fit and fit not in LEVELS:
                raise ValueError(f"{path.name}: job {row['job_id']} has fit {fit!r}")
            if fit:
                ratings[row["job_id"].strip()] = fit
    return ratings


@dataclass(frozen=True)
class Comparison:
    total: int
    matches: int
    mismatches: list[tuple[str, str, str]]  # job, by hand, evaluator
    baseline: int  # matches of an evaluator that always gave the most common rating

    @property
    def high_rated_low(self) -> list[str]:
        """Good jobs the evaluator would hide at the bottom: the worst mistake."""
        return [job for job, mine, its in self.mismatches if (mine, its) == ("high", "low")]


def compare(by_hand: dict[str, str], evaluator: dict[str, str]) -> Comparison:
    jobs = sorted(by_hand.keys() & evaluator.keys())
    mismatches = [
        (job, by_hand[job], evaluator[job]) for job in jobs if by_hand[job] != evaluator[job]
    ]
    most_common = Counter(by_hand[job] for job in jobs).most_common(1)
    return Comparison(
        total=len(jobs),
        matches=len(jobs) - len(mismatches),
        mismatches=mismatches,
        baseline=most_common[0][1] if most_common else 0,
    )


def _cell(text: str | None) -> str:
    return " ".join((text or "").split()).replace("|", "\\|")


def describe(name: str, rating: Rating, evaluation: Evaluation, by_hand: str | None) -> str:
    lines = [f"## {name}", "", f"**{rating.fit}** (score {rating.score:.0%})"]
    if by_hand:
        lines[-1] += f", by hand: **{by_hand}**"
    lines += ["", *(f"- {reason}" for reason in rating.reasons), ""]
    lines += ["| Has it | Requirement | Kind | Posting | CV |", "|---|---|---|---|---|"]
    for item in evaluation.requirements:
        kind = item.kind if item.importance == "required" else f"{item.kind}, nice to have"
        if item.kind == "years":
            kind += f": {item.years_shown:g} of {item.years_required:g}"
        cells = (MARKS[item.match], item.name, kind, item.posting_quote, item.cv_quote)
        lines.append("| " + " | ".join(_cell(cell) for cell in cells) + " |")
    lines += [f"- Ruled out: {item.name} ({item.posting_quote})" for item in evaluation.blockers]
    return "\n".join([*lines, ""])
