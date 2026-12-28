"""Ask Claude to evaluate one posting, with one retry, a cost log and a spending limit."""

import json
import time
from dataclasses import dataclass, field
from datetime import date
from typing import Any

import anthropic
from anthropic import transform_schema
from pydantic import ValidationError

from job_agents.evaluator.checks import find_problems
from job_agents.evaluator.prompt import SYSTEM, build_message
from job_agents.evaluator.schema import Evaluation

MAX_ATTEMPTS = 2
MAX_OUTPUT_TOKENS = 12_000
WAIT_SECONDS = 10

# Dollars per million tokens (input, output).
# https://platform.claude.com/docs/en/about-claude/pricing, checked on 2026-12-26.
PRICES = {
    "claude-opus-5-6": (4.00, 20.00),
    "claude-sonnet-5-6": (2.00, 10.00),
    "claude-haiku-5-5": (0.10, 0.50),  # for prompts of up to 100,000 tokens
}
OUTPUT_CONFIG = {"format": {"type": "json_schema", "schema": transform_schema(Evaluation)}}


class BudgetExceededError(Exception):
    """The next call could go over the spending limit."""


def price(model: str, input_tokens: int, output_tokens: int) -> float:
    input_price, output_price = PRICES[model]
    return (input_tokens * input_price + output_tokens * output_price) / 1_000_000


@dataclass
class Budget:
    limit: float
    spent: float = 0.0

    def check(self, worst_case: float) -> None:
        # Checked before the call: afterwards, the money is already spent.
        if self.spent + worst_case > self.limit:
            raise BudgetExceededError(
                f"${self.spent:.4f} spent, and the next call could cost ${worst_case:.4f}: "
                f"the limit is ${self.limit:.2f}"
            )


@dataclass
class Outcome:
    evaluation: Evaluation | None = None
    attempts: int = 0
    cost: float = 0.0
    input_tokens: int = 0
    output_tokens: int = 0
    # Why each rejected attempt was rejected.
    rejected: list[list[str]] = field(default_factory=list)


def worst_case_cost(model: str, message: str) -> float:
    # A token is never shorter than one byte, so counting bytes can only overestimate.
    # 1,000 more cover what the API adds to the prompt.
    size = len((SYSTEM + message + json.dumps(OUTPUT_CONFIG)).encode()) + 1_000
    return price(model, size, MAX_OUTPUT_TOKENS)


def read_answer(response: Any, posting: str, cv: str) -> tuple[Evaluation | None, list[str]]:
    # Any other stop reason means the answer may be cut off or not follow the schema.
    if response.stop_reason != "end_turn":
        return None, [f"the answer ended with stop_reason {response.stop_reason!r}"]
    text = "".join(block.text for block in response.content if block.type == "text")
    try:
        evaluation = Evaluation.model_validate_json(text)
    except ValidationError as error:
        return None, [f"the answer does not follow the schema: {error.error_count()} errors"]
    problems = find_problems(evaluation, posting, cv)
    return (None, problems) if problems else (evaluation, [])


def evaluate(
    client: anthropic.Anthropic, model: str, posting: str, cv: str, today: date, budget: Budget
) -> Outcome:
    outcome = Outcome()
    problems: list[str] = []
    while outcome.attempts < MAX_ATTEMPTS:
        message = build_message(posting, cv, today, problems)
        worst_case = worst_case_cost(model, message)
        try:
            budget.check(worst_case)
        except BudgetExceededError:
            if outcome.attempts == 0:
                raise
            outcome.rejected.append(["not retried: spending limit reached"])
            return outcome

        outcome.attempts += 1
        try:
            response = client.messages.create(
                model=model,
                max_tokens=MAX_OUTPUT_TOKENS,
                system=SYSTEM,
                messages=[{"role": "user", "content": message}],
                output_config=OUTPUT_CONFIG,
            )
        except (
            anthropic.APIConnectionError,
            anthropic.RateLimitError,
            anthropic.InternalServerError,
        ) as error:
            # Temporary failures. If the connection broke, the call may have been charged
            # anyway, so the worst case is counted.
            if isinstance(error, anthropic.APIConnectionError):
                outcome.cost += worst_case
                budget.spent += worst_case
            outcome.rejected.append([f"API error: {type(error).__name__}"])
            if outcome.attempts < MAX_ATTEMPTS:
                time.sleep(WAIT_SECONDS)
            continue

        cost = price(model, response.usage.input_tokens, response.usage.output_tokens)
        budget.spent += cost
        outcome.cost += cost
        outcome.input_tokens += response.usage.input_tokens
        outcome.output_tokens += response.usage.output_tokens

        outcome.evaluation, problems = read_answer(response, posting, cv)
        if outcome.evaluation:
            return outcome
        outcome.rejected.append(problems)
    return outcome
