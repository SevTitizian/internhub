"""Job sources. Each parse_* function turns one API payload into raw job dicts:

    external_id, title, company, domain, locations, country_hint, salary, description, url, posted,
    category, source, and optionally sponsorship / bachelors

The fetch_* functions only do the HTTP call, so parsers are tested against saved payloads.
"""

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

import httpx

from app.ingest.parsing import ISO, country_of, find_salary, to_text

COMPANIES_FILE = Path(__file__).with_name("companies.json")
SIMPLIFY_URL = "https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json"
SWE_CATEGORIES = {"Software", "Software Engineering", "AI/ML/Data"}
ATS_HOSTS = (
    "greenhouse.io",
    "lever.co",
    "ashbyhq.com",
    "myworkdayjobs.com",
    "workday",
    "icims.com",
    "smartrecruiters.com",
    "linkedin.com",
    "jobvite.com",
    "taleo.net",
    "oraclecloud.com",
    "successfactors",
    "ultipro.com",
    "paylocity.com",
    "adp.com",
    "bamboohr.com",
    "workable.com",
    "dayforcehcm.com",
    "eightfold.ai",
    "avature.net",
    "phenompeople.com",
    "simplify.jobs",
)


# ---------- parsers ----------


def parse_greenhouse(payload: dict, slug: str, domain: str) -> list[dict]:
    out = []
    for j in payload.get("jobs", []):
        desc = to_text(j.get("content"))
        out.append(
            dict(
                external_id=f"gh-{slug}-{j['id']}",
                title=j["title"],
                company=j.get("company_name") or slug.title(),
                domain=domain,
                locations=[(j.get("location") or {}).get("name", "")],
                country_hint=None,
                salary=find_salary(desc),
                description=desc,
                url=j["absolute_url"],
                posted=j.get("first_published") or j.get("updated_at"),
                category="Software",
                source="Greenhouse",
            )
        )
    return out


def parse_lever(payload: list, slug: str, domain: str) -> list[dict]:
    out = []
    for j in payload:
        cats = j.get("categories") or {}
        desc = j.get("descriptionPlain") or ""
        sr = j.get("salaryRange") or {}
        salary = ""
        if sr.get("min"):
            salary = f"{sr['min']:,.0f}-{sr['max']:,.0f} {sr.get('currency', '')} ({sr.get('interval', '')})"
        out.append(
            dict(
                external_id=f"lv-{slug}-{j['id']}",
                title=j["text"],
                company=slug.title(),
                domain=domain,
                locations=cats.get("allLocations") or [cats.get("location", "")],
                country_hint=ISO.get((j.get("country") or "").upper()),
                salary=salary or find_salary(desc),
                description=desc,
                url=j["hostedUrl"],
                posted=j.get("createdAt"),
                category="Software",
                source="Lever",
            )
        )
    return out


def parse_ashby(payload: dict, slug: str, domain: str) -> list[dict]:
    out = []
    for j in payload.get("jobs", []):
        if not j.get("isListed", True):
            continue
        desc = j.get("descriptionPlain") or ""
        comp = (j.get("compensation") or {}).get("scrapeableCompensationSalarySummary") or ""
        country = ((j.get("address") or {}).get("postalAddress") or {}).get("addressCountry", "")
        out.append(
            dict(
                external_id=f"ab-{slug}-{j['id']}",
                title=j["title"].strip(),
                company=slug.title(),
                domain=domain,
                locations=[j.get("location", "")] + [s.get("location", "") for s in j.get("secondaryLocations") or []],
                country_hint=ISO.get(country.upper()) or country_of(country),
                salary=comp or find_salary(desc),
                description=desc,
                url=j.get("applyUrl") or j["jobUrl"],
                posted=j.get("publishedAt"),
                category="Software",
                source="Ashby",
            )
        )
    return out


def parse_simplify(payload: list) -> list[dict]:
    out = []
    for j in payload:
        if "Summer 2027" not in j.get("terms", []) or not j.get("active") or not j.get("is_visible", True):
            continue
        if j.get("category") not in SWE_CATEGORIES:
            continue
        host = urlparse(j["url"]).netloc.lower()
        domain = "" if any(h in host for h in ATS_HOSTS) else host.removeprefix("www.")
        degrees = j.get("degrees") or []
        desc = f"{j['category']} internship." + (f" Open to: {', '.join(degrees)}." if degrees else "")
        out.append(
            dict(
                external_id=f"sj-{j['id']}",
                title=j["title"],
                company=j["company_name"],
                domain=domain,
                locations=j.get("locations") or [],
                country_hint=None,
                salary="",
                description=desc,
                url=j["url"],
                posted=j.get("date_posted"),
                category=j["category"],
                source="SimplifyJobs",
                sponsorship=j.get("sponsorship", ""),
                bachelors=not degrees or any(d in degrees for d in ("Bachelor's", "Associate's")),
            )
        )
    return out


# ---------- fetchers ----------

BOARDS = {
    "greenhouse": ("https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true", parse_greenhouse),
    "lever": ("https://api.lever.co/v0/postings/{slug}?mode=json", parse_lever),
    "ashby": ("https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true", parse_ashby),
}


# companies.json maps each board slug to the company's domain (used for its logo), or to
# {"domain": ..., "name": ...} when the board's slug isn't the company's name (Kraken's is "payward").
Companies = dict[str, dict[str, str | dict[str, str]]]


def load_companies() -> Companies:
    return json.loads(COMPANIES_FILE.read_text())


def fetch_boards(client: httpx.Client, companies: Companies) -> tuple[list[dict], list[str]]:
    """All company-board postings, fetched in parallel. Returns (jobs, names of boards that failed)."""
    tasks = [(ats, slug, entry) for ats, cos in companies.items() for slug, entry in cos.items()]

    def run(task):
        ats, slug, entry = task
        domain, name = (entry["domain"], entry.get("name")) if isinstance(entry, dict) else (entry, None)
        url, parse = BOARDS[ats]
        try:
            resp = client.get(url.format(slug=slug))
            resp.raise_for_status()
            jobs = parse(resp.json(), slug, domain)
            if name:
                for job in jobs:
                    job["company"] = name
            return jobs, None
        except (httpx.HTTPError, ValueError, KeyError):
            return [], f"{ats}:{slug}"

    with ThreadPoolExecutor(12) as ex:
        results = list(ex.map(run, tasks))
    return [j for jobs, _ in results for j in jobs], [err for _, err in results if err]


def fetch_simplify(client: httpx.Client) -> list[dict]:
    resp = client.get(SIMPLIFY_URL, timeout=120)
    resp.raise_for_status()
    return parse_simplify(resp.json())
