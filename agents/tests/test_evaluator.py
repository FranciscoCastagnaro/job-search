import json
from datetime import date
from pathlib import Path
from types import SimpleNamespace

import anthropic
import httpx2
import pytest

from job_agents.evaluator import claude
from job_agents.evaluator.__main__ import run
from job_agents.evaluator.checks import contains_quote, find_problems
from job_agents.evaluator.claude import Budget, BudgetExceededError, evaluate
from job_agents.evaluator.rating import rate
from job_agents.evaluator.report import compare, read_ratings
from job_agents.evaluator.schema import Blocker, Evaluation, Requirement

MODEL = "claude-sonnet-5-6"
TODAY = date(2027, 1, 1)
CV = "Built Python/Django services with\nCelery. Tools: Docker, Claude \nCode"
POSTING = "Backend Engineer. We need Django, 3+ years of Python and Kafka. You’ll maintain APIs."


def requirement(match: str = "full", kind: str = "skill", **changes: object) -> Requirement:
    fields = {
        "name": "Django",
        "kind": kind,
        "importance": "required",
        "posting_quote": "We need Django",
        "match": match,
        "cv_quote": None if match == "none" else "Python/Django services",
        "years_required": None,
        "years_shown": None,
    }
    return Requirement(**(fields | changes))


def years(required: float, shown: float) -> Requirement:
    return requirement(kind="years", years_required=required, years_shown=shown)


def evaluation(*requirements: Requirement, blockers: tuple[Blocker, ...] = ()) -> Evaluation:
    return Evaluation(requirements=list(requirements), blockers=list(blockers))


MAIN = requirement(kind="main_technology")
VALID = evaluation(MAIN)
INVENTED = evaluation(requirement(kind="main_technology", cv_quote="10 years of Django"))


class FakeClient:
    """Returns the prepared answers in order, without calling the API."""

    def __init__(self, *answers: object) -> None:
        self.answers = list(answers)
        self.requests: list[dict] = []
        self.messages = SimpleNamespace(create=self.create)

    def create(self, **request: object) -> SimpleNamespace:
        self.requests.append(request)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        text, stop_reason = answer if isinstance(answer, tuple) else (answer, "end_turn")
        if isinstance(text, Evaluation):
            text = text.model_dump_json()
        return SimpleNamespace(
            content=[SimpleNamespace(type="text", text=text)],
            stop_reason=stop_reason,
            usage=SimpleNamespace(input_tokens=1_000, output_tokens=1_000),
        )


# Quotes


@pytest.mark.parametrize("quote", ["Django services with Celery", "claude code", "Docker"])
def test_finds_quotes_despite_line_breaks_and_case(quote: str) -> None:
    assert contains_quote(CV, quote)


@pytest.mark.parametrize("quote", ["Kubernetes", "Pyth", "", "  ", "..."])
def test_rejects_invented_partial_and_empty_quotes(quote: str) -> None:
    assert not contains_quote(CV, quote)


def test_finds_quotes_with_another_kind_of_apostrophe() -> None:
    assert contains_quote(POSTING, "You'll maintain APIs")


def test_reports_every_kind_of_problem() -> None:
    answer = evaluation(
        requirement(posting_quote="We need Rust"),
        requirement(cv_quote=None),
        requirement(cv_quote="10 years of Django"),
        requirement(kind="years"),
    )
    assert len(find_problems(answer, POSTING, CV)) == 5  # and there is no main technology
    assert find_problems(VALID, POSTING, CV) == []


# Rating rules


@pytest.mark.parametrize(
    ("requirements", "expected"),
    [
        ([MAIN], "high"),
        ([MAIN] + [requirement()] * 5 + [requirement("none")] * 4, "high"),  # exactly 60%
        ([MAIN] + [requirement()] * 4 + [requirement("none")] * 5, "medium"),  # 50%
        ([MAIN, requirement("half"), requirement("none")], "medium"),  # 50%
        ([requirement("half", "main_technology")] + [requirement()] * 9, "medium"),
        ([requirement("none", "main_technology")] + [requirement()] * 9, "low"),
        ([MAIN, requirement("none", "main_technology")] + [requirement()] * 9, "medium"),
        ([MAIN, requirement("half", "main_technology")] + [requirement()] * 9, "high"),
        ([MAIN] + [requirement("half", "main_technology")] * 2 + [requirement()] * 9, "medium"),
        ([MAIN, years(6, 5)], "high"),
        ([MAIN, years(7, 5)], "medium"),
        ([MAIN, years(20, 0)], "medium"),
        ([MAIN, requirement("none", "background")], "medium"),
        ([MAIN, requirement("none", "background", importance="nice_to_have")], "high"),
        ([MAIN, requirement("none", importance="nice_to_have")], "high"),
        ([MAIN, requirement("none", "other")], "high"),
    ],
)
def test_rating_rules(requirements: list[Requirement], expected: str) -> None:
    assert rate(evaluation(*requirements)).fit == expected


def test_a_blocker_makes_any_job_low() -> None:
    blocker = Blocker(name="US only", posting_quote="US only")
    assert rate(evaluation(MAIN, blockers=(blocker,))).fit == "low"


# Calls, retries and cost


def ask(client: FakeClient, limit: float = 10) -> tuple[claude.Outcome, Budget]:
    budget = Budget(limit)
    return evaluate(client, MODEL, POSTING, CV, TODAY, budget), budget


def test_a_valid_answer_needs_one_call_and_logs_its_cost() -> None:
    outcome, budget = ask(FakeClient(VALID))
    assert outcome.evaluation == VALID
    assert outcome.attempts == 1
    assert outcome.cost == budget.spent == pytest.approx(0.012)


@pytest.mark.parametrize("bad", [INVENTED, "not json", (VALID, "max_tokens"), ("", "refusal")])
def test_an_invalid_answer_is_retried_once(bad: object) -> None:
    outcome, budget = ask(FakeClient(bad, VALID))
    assert outcome.evaluation == VALID
    assert len(outcome.rejected) == 1
    assert budget.spent == pytest.approx(0.024)


def test_the_retry_says_what_was_wrong() -> None:
    client = FakeClient(INVENTED, VALID)
    ask(client)
    assert "10 years of Django" in client.requests[1]["messages"][0]["content"]


def test_two_invalid_answers_are_an_error() -> None:
    client = FakeClient(INVENTED, INVENTED, VALID)
    outcome, _ = ask(client)
    assert outcome.evaluation is None
    assert outcome.attempts == len(outcome.rejected) == 2


def test_a_broken_connection_counts_as_the_worst_case(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(claude, "WAIT_SECONDS", 0)
    request = httpx2.Request("POST", "https://api.anthropic.com")
    outcome, budget = ask(FakeClient(anthropic.APIConnectionError(request=request), VALID))
    assert outcome.evaluation == VALID
    assert budget.spent > 0.12


def test_nothing_is_sent_if_the_worst_case_is_over_the_limit() -> None:
    client = FakeClient(VALID)
    with pytest.raises(BudgetExceededError):
        ask(client, limit=0.05)
    assert client.requests == []


# A complete run


def test_run_logs_everything_and_never_sends_the_ratings(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    (tmp_path / "jobs").mkdir()
    jobs = [tmp_path / "jobs" / f"00{number}-job.md" for number in (1, 2, 3)]
    for job in jobs:
        job.write_text(POSTING)
    (tmp_path / "cv.md").write_text(CV)
    (tmp_path / "ratings.csv").write_text(
        'job_id,fit,interest,reason\n001,high,,"SECRET REASON"\n002,low,,\n003,high,,\n'
    )
    client = FakeClient(VALID, VALID, INVENTED, INVENTED)
    log = json.loads(run(client, jobs, MODEL, 10, tmp_path).read_text())

    assert [job["status"] for job in log["jobs"]] == ["ok", "ok", "error"]
    assert log["spent"] == pytest.approx(sum(job["cost"] for job in log["jobs"]))
    assert "SECRET REASON" not in str(client.requests)
    output = capsys.readouterr().out
    assert "Same rating as yours: 1 of 2" in output
    assert "002: you low, evaluator high" in output


def test_run_stops_at_the_limit_and_keeps_what_was_done(tmp_path: Path) -> None:
    (tmp_path / "jobs").mkdir()
    jobs = [tmp_path / "jobs" / f"00{number}-job.md" for number in (1, 2)]
    for job in jobs:
        job.write_text(POSTING)
    (tmp_path / "cv.md").write_text(CV)
    limit = claude.worst_case_cost(MODEL, "x" * 400) + 0.005
    log_file = run(FakeClient(VALID, VALID), jobs, MODEL, limit, tmp_path)
    log = json.loads(log_file.read_text())
    assert len(log["jobs"]) == 1
    assert "the limit is" in log["stopped"]


# Comparison


def test_comparison_shows_the_baseline_and_the_worst_mistakes() -> None:
    mine = {"001": "high", "002": "high", "003": "low", "009": "low"}
    result = compare(mine, {"001": "low", "002": "high", "003": "low"})
    assert (result.matches, result.total, result.baseline) == (2, 3, 2)
    assert result.high_rated_low == ["001"]


def test_a_misspelled_rating_is_an_error(tmp_path: Path) -> None:
    path = tmp_path / "ratings.csv"
    path.write_text("job_id,fit,interest,reason\n001,hihg,,\n")
    with pytest.raises(ValueError, match="hihg"):
        read_ratings(path)
