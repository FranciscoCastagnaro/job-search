"""Calculate the rating from Claude's answer, following docs/rating-rules.md."""

from dataclasses import dataclass
from typing import Literal

from job_agents.evaluator.schema import Evaluation

Fit = Literal["high", "medium", "low"]

HIGH_SCORE = 0.60
HIGH_MAIN_SCORE = 0.75
YEARS_TOLERANCE = 1
POINTS = {"full": 1.0, "half": 0.5, "none": 0.0}


@dataclass(frozen=True)
class Rating:
    fit: Fit
    score: float
    reasons: list[str]


def rate(evaluation: Evaluation) -> Rating:
    # A main technology always counts, even if the posting calls it "nice to have".
    main = [item for item in evaluation.requirements if item.kind == "main_technology"]
    required = [item for item in evaluation.requirements if item.importance == "required"]
    skills = main + [item for item in required if item.kind == "skill"]
    score = sum(POINTS[item.match] for item in skills) / len(skills)

    if evaluation.blockers:
        return Rating("low", score, [f"ruled out: {item.name}" for item in evaluation.blockers])

    # Alternatives such as "Node or Django" are a single item, so several items mean that the
    # job needs them together. Having one avoids a low, but a high needs most of them.
    main_score = sum(POINTS[item.match] for item in main) / len(main)
    if main_score == 0:
        names = ", ".join(item.name for item in main)
        return Rating("low", score, [f"main technology missing: {names}"])

    # Each of these lowers high to medium. None of them can lower it to low.
    reasons = []
    if main_score < HIGH_MAIN_SCORE:
        weak = ", ".join(item.name for item in main if item.match != "full")
        reasons.append(f"main technologies not fully covered: {weak}")
    if score < HIGH_SCORE:
        reasons.append(f"{score:.0%} of the important requirements, under {HIGH_SCORE:.0%}")
    for item in required:
        if item.kind == "years":
            missing = (item.years_required or 0) - (item.years_shown or 0)
            if missing > YEARS_TOLERANCE:
                reasons.append(f"{missing:.2g} years short: {item.name}")
        elif item.kind == "background" and item.match == "none":
            reasons.append(f"required background missing: {item.name}")

    if reasons:
        return Rating("medium", score, reasons)
    return Rating("high", score, [f"{score:.0%} of the important requirements"])
