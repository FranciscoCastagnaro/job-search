"""Checks that the schema cannot make: that quotes are real and the answer is coherent."""

import re

from job_agents.evaluator.schema import Evaluation

SAME_CHARACTER = str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-"})


def normalize(text: str) -> str:
    """Ignore differences that do not change the words: spaces, line breaks, case, quote marks."""
    return " ".join(text.translate(SAME_CHARACTER).split()).casefold()


def contains_quote(source: str, quote: str) -> bool:
    words = normalize(quote)
    if not re.search(r"\w", words):
        return False
    # Whole words only: "AI" must not be found inside "maintain".
    start = r"(?<!\w)" if words[0].isalnum() else ""
    end = r"(?!\w)" if words[-1].isalnum() else ""
    return re.search(start + re.escape(words) + end, normalize(source)) is not None


def find_problems(evaluation: Evaluation, posting: str, cv: str) -> list[str]:
    """Return what is wrong with the answer. An empty list means it can be used."""
    problems = []
    for item in [*evaluation.requirements, *evaluation.blockers]:
        if not contains_quote(posting, item.posting_quote):
            problems.append(f"{item.name}: not in the posting: {item.posting_quote!r}")

    for item in evaluation.requirements:
        if item.match != "none" and item.cv_quote is None:
            problems.append(f"{item.name}: match is {item.match!r} but there is no cv_quote")
        if item.cv_quote is not None and not contains_quote(cv, item.cv_quote):
            problems.append(f"{item.name}: not in the CV: {item.cv_quote!r}")
        if item.kind == "years" and (item.years_required is None or item.years_shown is None):
            problems.append(f"{item.name}: years_required and years_shown are needed")

    if not any(item.kind == "main_technology" for item in evaluation.requirements):
        problems.append("there is no requirement with kind 'main_technology'")
    return problems
