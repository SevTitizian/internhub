from datetime import UTC, datetime

import pytest

from app.ingest.parsing import bachelors_ok, country_of, find_salary, is_match, is_swe_title, parse_posted, to_text


@pytest.mark.parametrize(
    ("loc", "expected"),
    [
        ("Toronto, ON", "CA"),
        ("Waterloo, Ontario, Canada", "CA"),
        ("London, England", "GB"),
        ("San Francisco, CA", "US"),
        ("New York", "US"),
        ("Remote - US", "US"),
        ("Berlin, Germany", None),
        ("", None),
    ],
)
def test_country_of(loc, expected):
    assert country_of(loc) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Pay is $45 - $55 per hour.", "$45 - $55 per hour"),
        ("Range: $120,000 - $150,000/yr", "$120,000 - $150,000/yr"),
        ("Salary £30k - £35k", "£30k - £35k"),
        ("Up to $40-$50 hourly", "$40-$50 /hr"),
        ("Team of $5 - $10 people", ""),
        ("No pay info here", ""),
    ],
)
def test_find_salary(text, expected):
    assert find_salary(text) == expected


def test_is_match():
    assert is_match("Software Engineering Intern", "Starts May 2027")
    assert is_match("Data Co-op (Summer 2027)", "")
    assert not is_match("Software Engineer", "Summer 2027")  # not an internship
    assert not is_match("Marketing Intern", "Summer 2027")  # not software
    assert not is_match("Software Intern", "Summer 2026")  # wrong term
    assert not is_match("High School Software Intern", "Summer 2027")


def test_bachelors_ok():
    assert bachelors_ok("Pursuing a BS in CS")
    assert bachelors_ok("No degree mentioned")
    assert not bachelors_ok("Must be enrolled in a PhD program")
    assert bachelors_ok("Bachelor's, Master's or PhD students")


def test_to_text_unescapes_double_encoded_html():
    assert to_text("&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;") == "Hello & welcome"


@pytest.mark.parametrize(
    "value", ["2026-09-01T12:00:00Z", "2026-09-01T08:00:00-04:00", 1788264000, 1788264000000, "1788264000"]
)
def test_parse_posted_formats(value):
    assert parse_posted(value) == datetime(2026, 9, 1, 12, tzinfo=UTC)


@pytest.mark.parametrize("value", [None, "", "not a date"])
def test_parse_posted_invalid(value):
    assert parse_posted(value) is None


@pytest.mark.parametrize(
    "title",
    [
        "Software Engineer Intern",
        "Software Engineer Intern - Data Analytics",  # names a software role, so analytics doesn't drop it
        "Machine Learning Intern",
        "Data Science Intern, Algorithms",
        "Research Scientist Intern - Recommendation",
        "Embedded Software Co-op",
        "Production Digitalization Intern - Data / Computer Science",
        "Web Developer Intern, Marketing Technology",
        "Data Scientist Intern - Product Analytics",
        "Data Science & Analytics Intern",
        "College to Corporate IT Intern - Application Development",
        "Quantitative Development & Strategy Intern",
        "Site Reliability Engineer Intern",
        "Intern, Motor Control Software Development and Validation Engineer",
        "Feasibility Informatics Industrial Placement Intern",  # a UK "industrial placement" is an internship
    ],
)
def test_swe_titles_are_kept(title):
    assert is_swe_title(title)


@pytest.mark.parametrize(
    "title",
    [
        "Data Analyst Intern",
        "Business Analytics Intern - Commercial Sales",
        "IT Innovation & Research Intern - Summer 2027",
        "Quality Systems Apex Co-op",
        "Quality & Data Analytics Co-op",
        "GIS Co-op",
        "Mechanical Engineering Intern",
        "Business Operations Engineer Intern",
        "Summer Internship - Business Intelligence",
        "2027 Flight Test Engineer Intern",
        "2027 Optical Payload Engineer Intern",
        "2027 Industrial Engineer Intern",
        "Intern, Vehicle Motion Controls Engineer, Summer 2027",
        "Enterprise Data Governance Intern",
        "AME Intern - Logistics Engineering",
        "Reliability Engineer Intern",
    ],
)
def test_non_swe_titles_are_dropped(title):
    assert not is_swe_title(title)
