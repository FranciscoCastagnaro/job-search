from pathlib import Path
from urllib.error import HTTPError

import pytest

from job_agents.save_jobs import get_job, html_to_text, save_jobs

ASHBY_URL = "https://jobs.ashbyhq.com/acme/1111-aaaa"
GREENHOUSE_URL = "https://boards.greenhouse.io/acme/jobs/42"


def fake_fetch(url: str) -> dict:
    if "ashbyhq" in url:
        return {
            "jobs": [
                {
                    "title": "Backend Engineer",
                    "location": "Egypt",
                    "secondaryLocations": [{"location": "Argentina"}],
                    "jobUrl": ASHBY_URL,
                    "descriptionPlain": "You know Django.",
                    "compensation": {"compensationTierSummary": "$50K - $70K"},
                }
            ]
        }
    if url.endswith("/42"):
        return {
            "title": "Data Engineer",
            "location": {"name": "Buenos Aires"},
            "absolute_url": GREENHOUSE_URL,
            "content": "&lt;p&gt;SQL &amp;amp; Python&lt;/p&gt;",
        }
    raise HTTPError(url, 404, "Not Found", None, None)


def write_urls(private_dir: Path, *urls: str) -> None:
    (private_dir / "job_urls.txt").write_text("\n".join(urls), encoding="utf-8")


def test_html_to_text_keeps_lists_readable() -> None:
    content = "&lt;h2&gt;Needs&lt;/h2&gt;&lt;ul&gt;&lt;li&gt;Python&lt;/li&gt;&lt;/ul&gt;"
    assert html_to_text(content) == "Needs\n\n- Python"


def test_reads_ashby_and_greenhouse_jobs() -> None:
    ashby_job = get_job(ASHBY_URL, fake_fetch)
    assert ashby_job.salary == "$50K - $70K"
    assert ashby_job.location == "Egypt; Argentina"
    assert get_job(GREENHOUSE_URL, fake_fetch).text == "SQL & Python"


def test_unsupported_link_is_rejected() -> None:
    with pytest.raises(ValueError, match="unsupported link"):
        get_job("https://example.com/jobs/1", fake_fetch)


def test_closed_and_unsupported_jobs_do_not_stop_the_others(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_urls(
        tmp_path,
        "https://jobs.ashbyhq.com/acme/9999-gone",
        "https://boards.greenhouse.io/acme/jobs/404",
        "https://example.com/jobs/1",
        GREENHOUSE_URL,
    )
    save_jobs(tmp_path, fake_fetch)

    assert [path.name for path in (tmp_path / "jobs").iterdir()] == ["004-data-engineer.md"]
    output = capsys.readouterr().out
    assert output.count("closed") == 2
    assert output.count("ERROR") == 1


def test_running_again_keeps_existing_ratings(tmp_path: Path) -> None:
    write_urls(tmp_path, ASHBY_URL)
    save_jobs(tmp_path, fake_fetch)
    ratings = tmp_path / "ratings.csv"
    assert ratings.read_text() == "job_id,fit,interest,reason\n001,,,\n"

    ratings.write_text('job_id,fit,interest,reason\n001,high,yes,"Django, yes"\n')
    write_urls(tmp_path, ASHBY_URL, GREENHOUSE_URL)
    save_jobs(tmp_path, fake_fetch)
    assert ratings.read_text() == 'job_id,fit,interest,reason\n001,high,yes,"Django, yes"\n002,,,\n'
