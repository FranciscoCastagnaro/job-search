"""The answer Claude must return.

Claude only finds requirements and matches them with the CV. It does not choose
the rating: rating.py calculates it from this answer.
"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Requirement(StrictModel):
    name: str = Field(description="Short name, such as 'Django' or '5+ years of Python'.")
    kind: Literal["main_technology", "skill", "years", "background", "other"]
    importance: Literal["required", "nice_to_have"]
    posting_quote: str = Field(description="Exact words copied from the posting.")
    match: Literal["full", "half", "none"]
    cv_quote: str | None = Field(description="Exact words copied from the CV, or null.")
    years_required: float | None = Field(description="Only for kind 'years', otherwise null.")
    years_shown: float | None = Field(description="Only for kind 'years', otherwise null.")


class Blocker(StrictModel):
    name: str = Field(description="What rules the candidate out, such as 'Must live in the US'.")
    posting_quote: str = Field(description="Exact words copied from the posting.")


class Evaluation(StrictModel):
    requirements: list[Requirement]
    blockers: list[Blocker]
