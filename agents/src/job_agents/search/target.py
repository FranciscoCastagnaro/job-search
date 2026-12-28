"""What the person is looking for. The CV says what they have done, not what they want."""

from pathlib import Path

from pydantic import BaseModel, ConfigDict


class Target(BaseModel):
    model_config = ConfigDict(extra="forbid")

    goal: str
    country: str  # two letters, such as AR
    location: str
    min_salary: str = ""
    exclude: list[str] = []
    earlier_decisions: str = ""  # filled in by the program, see decisions.py


def read_target(path: Path) -> Target:
    return Target.model_validate_json(path.read_text(encoding="utf-8"))


def describe(target: Target) -> str:
    lines = [
        f"Wants: {target.goal}",
        f"Country: {target.country}",
        f"Location: {target.location}",
    ]
    if target.min_salary:
        lines.append(f"Minimum salary: {target.min_salary}")
    if target.exclude:
        lines.append(f"Does not want: {'; '.join(target.exclude)}")
    if target.earlier_decisions:
        lines += [
            "What they said about earlier jobs (a guide to their taste, not strict rules):",
            target.earlier_decisions,
        ]
    return "\n".join(lines)
