import subprocess
from pathlib import Path

import pytest


def check_ignore(path: str) -> int:
    """Return the exit code of git check-ignore for a path."""
    return subprocess.run(
        ["git", "check-ignore", "-q", path], cwd=Path(__file__).resolve().parents[2]
    ).returncode


@pytest.mark.parametrize("path", ["data/private/cv.md", ".env", ".env.local"])
def test_private_paths_are_ignored(path: str) -> None:
    assert check_ignore(path) == 0


def test_env_example_is_not_ignored() -> None:
    assert check_ignore(".env.example") == 1
