from pathlib import Path

import pytest

from job_agents.list_jobs import list_board, write_open_jobs
from job_agents.save_jobs import add_picked_urls

ASHBY_BOARD = "https://jobs.ashbyhq.com/Acme%20Careers"
GREENHOUSE_BOARD = "https://boards.greenhouse.io/acme"


def fake_fetch(url: str) -> dict:
    if "Acme%20Careers" in url:
        return {
            "jobs": [
                ashby_job("Backend Engineer", "aaa-1"),
                ashby_job("iOS Developer", "bbb-2"),
                ashby_job("Office Manager", "ccc-3"),
                ashby_job("Secret Engineer", "ddd-4", is_listed=False),
            ]
        }
    if "greenhouse" in url:
        return {
            "jobs": [
                {
                    "id": 42,
                    "title": "Data Engineer",
                    "location": {"name": "Remote"},
                    "absolute_url": "https://acme.com/careers?gh_jid=42",
                }
            ]
        }
    raise OSError("board is down")


def ashby_job(title: str, job_id: str, is_listed: bool = True) -> dict:
    url = f"{ASHBY_BOARD}/{job_id}"
    return {"title": title, "location": "Remote", "jobUrl": url, "isListed": is_listed}


def test_lists_only_technical_and_listed_jobs() -> None:
    titles = [title for title, _, _ in list_board(ASHBY_BOARD, fake_fetch)]
    assert titles == ["Backend Engineer", "iOS Developer"]


def test_greenhouse_links_can_be_downloaded_later() -> None:
    [(_, _, url)] = list_board(GREENHOUSE_BOARD, fake_fetch)
    assert url == "https://boards.greenhouse.io/acme/jobs/42"


def test_skips_saved_jobs_and_broken_boards(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    broken = "https://jobs.ashbyhq.com/down"
    (tmp_path / "boards.txt").write_text(f"{broken}\n{ASHBY_BOARD}\n{GREENHOUSE_BOARD}\n")
    # The same job, with the board name written differently.
    (tmp_path / "job_urls.txt").write_text("https://jobs.ashbyhq.com/acme%20careers/AAA-1\n")
    write_open_jobs(tmp_path, fake_fetch)

    listed = (tmp_path / "open_jobs.txt").read_text()
    assert "Backend Engineer" not in listed
    assert "iOS Developer" in listed
    assert "Data Engineer" in listed
    assert "ERROR OSError" in capsys.readouterr().out


def test_picked_jobs_are_added_once_and_stay_marked(tmp_path: Path) -> None:
    saved = "https://boards.greenhouse.io/other/jobs/7"
    (tmp_path / "boards.txt").write_text(f"{ASHBY_BOARD}\n")
    (tmp_path / "job_urls.txt").write_text(f"{saved}\n")
    write_open_jobs(tmp_path, fake_fetch)
    open_jobs = tmp_path / "open_jobs.txt"
    open_jobs.write_text(open_jobs.read_text().replace("[ ] iOS", "[x] iOS"))

    write_open_jobs(tmp_path, fake_fetch)
    assert "[x] iOS Developer" in open_jobs.read_text()

    add_picked_urls(tmp_path)
    add_picked_urls(tmp_path)
    urls = (tmp_path / "job_urls.txt").read_text().split()
    assert urls == [saved, f"{ASHBY_BOARD}/bbb-2"]
