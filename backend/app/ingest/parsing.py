"""Pure text helpers for ingestion: no network or database, so they are easy to unit test."""

import html
import re
from datetime import UTC, datetime

COUNTRIES = {"US": "United States", "CA": "Canada", "GB": "United Kingdom"}
ISO = {"US": "US", "USA": "US", "CA": "CA", "CAN": "CA", "GB": "GB", "UK": "GB", "GBR": "GB"}

SUMMER_2027 = re.compile(r"(summer|may|june|jun|july|aug(ust)?)\W{0,5}(of\W+)?2027|2027\W+summer", re.I)
INTERN = re.compile(r"\b(intern|internship|co-?op)\b", re.I)
SWE = re.compile(
    r"software|swe\b|developer|engineer|full.?stack|backend|front.?end|machine learning|\bml\b|\bai\b|data", re.I
)
SALARY = re.compile(
    r"[$£]\s?\d[\d,]*(?:\.\d+)?\s?[kK]?\s*(?:-|–|—|to)\s*[$£]?\s?\d[\d,]*(?:\.\d+)?\s?[kK]?"
    r"(?:\s*(?:/|per\s)\s*(?:hr|hour|yr|year))?"
)
BACHELORS = re.compile(
    r"bachelor|undergrad|\bb\.?s\.?(?=\W)|\bb\.?a\.?(?=\W)|associate|any degree|all degree|college student", re.I
)
ADVANCED = re.compile(r"\bmaster|\bm\.?s\.?(?=\W)|\bph\.?d|doctora|\bgraduate (student|program|degree)|\bmba\b", re.I)

US_STATES = {
    "AL",
    "AK",
    "AZ",
    "AR",
    "CA",
    "CO",
    "CT",
    "DE",
    "FL",
    "GA",
    "HI",
    "ID",
    "IL",
    "IN",
    "IA",
    "KS",
    "KY",
    "LA",
    "ME",
    "MD",
    "MA",
    "MI",
    "MN",
    "MS",
    "MO",
    "MT",
    "NE",
    "NV",
    "NH",
    "NJ",
    "NM",
    "NY",
    "NC",
    "ND",
    "OH",
    "OK",
    "OR",
    "PA",
    "RI",
    "SC",
    "SD",
    "TN",
    "TX",
    "UT",
    "VT",
    "VA",
    "WA",
    "WV",
    "WI",
    "WY",
    "DC",
}
CA_PROVINCES = {"ON", "BC", "AB", "QC", "NS", "NB", "MB", "SK", "NL"}
US_WORDS = re.compile(
    r"\b(usa|u\.s\.|united states|us|nyc|sf|bay area|new york|san francisco|seattle|austin|boston|chicago|"
    r"los angeles|palo alto|mountain view|sunnyvale|menlo park|redwood city|san jose|cupertino|santa clara|"
    r"atlanta|denver|remote - us|remote, us)\b",
    re.I,
)
CA_WORDS = re.compile(r"\b(canada|toronto|vancouver|montreal|montréal|waterloo|ottawa|calgary|kitchener)\b", re.I)
GB_WORDS = re.compile(
    r"\b(uk|u\.k\.|united kingdom|london|england|scotland|wales|manchester|edinburgh|cambridge, uk|bristol|belfast)\b",
    re.I,
)


def country_of(loc: str) -> str | None:
    """Best-effort country (US/CA/GB) from a free-text location."""
    if not loc:
        return None
    if CA_WORDS.search(loc):
        return "CA"
    if GB_WORDS.search(loc):
        return "GB"
    m = re.search(r",\s*([A-Z]{2})\b", loc)
    if m:
        if m.group(1) in CA_PROVINCES:
            return "CA"
        if m.group(1) in US_STATES:
            return "US"
    if US_WORDS.search(loc):
        return "US"
    return None


def to_text(raw: str | None) -> str:
    """Strip HTML tags and entities (Greenhouse double-encodes its content)."""
    text = re.sub(r"<[^>]+>", " ", html.unescape(raw or ""))
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def find_salary(text: str) -> str:
    """First plausible pay range: amounts of 1,000+ (or 'k'), or any amount followed by an hourly unit."""
    for m in SALARY.finditer(text):
        found = m.group(0).strip()
        nums = [
            float(n.replace(",", "")) * (1000 if k else 1)
            for n, k in re.findall(r"(\d[\d,]*(?:\.\d+)?)\s?([kK])?", found)
        ]
        hourly = re.search(r"hr|hour", f"{found} {text[m.end() : m.end() + 25]}", re.I)
        if nums and (min(nums) >= 1000 or hourly):
            unit_missing = hourly and max(nums) < 1000 and not re.search(r"hr|hour", found, re.I)
            return found + (" /hr" if unit_missing else "")
    return ""


def bachelors_ok(text: str) -> bool:
    """False only when the text asks for a master's/PhD program and never mentions bachelor's/undergrad."""
    return bool(BACHELORS.search(text)) or not ADVANCED.search(text)


# Titles that name a non-engineering role. They are dropped unless the title also names a software role.
NON_SWE = re.compile(
    r"analyst|analytics|business intelligence|\bgis\b|geographic information|sales|marketing|policy|clinical"
    r"|finance|accounting|actuar|business operations|rev ?ops|people|recruit|legal|supply chain|procurement"
    r"|quality|mechanical|electrical|civil|chemical|manufacturing|process engineer|hardware|construction"
    r"|industrial engineer|industrialization|optical|low observables|mission operations|flight test|field test"
    r"|logistics|sourcing|ai strategy|governance|power electronics|\bcontrols? engineer|reliability engineer|payload",
    re.I,
)
IT_ROLE = re.compile(r"\bIT\b")  # case-sensitive: IT support and IT innovation roles, not the word "it"
STRONG_SWE = re.compile(
    r"software|developer|\bswe\b|full.?stack|back.?end|front.?end|programmer|machine learning|\bml\b"
    r"|data engineer|ai engineer|platform engineer|devops|site reliability|\bsre\b|security engineer"
    r"|mobile|\bios\b|android|\bweb\b|data scien|application development",
    re.I,
)


def is_swe_title(title: str) -> bool:
    """False for titles that name a non-engineering role and no software role."""
    return bool(STRONG_SWE.search(title)) or not (NON_SWE.search(title) or IT_ROLE.search(title))


def is_match(title: str, text: str) -> bool:
    """A summer 2027 software internship: intern + software words in the title, the term anywhere."""
    return bool(
        not re.search(r"high school", title, re.I)
        and INTERN.search(title)
        and SWE.search(title)
        and SUMMER_2027.search(f"{title} {text}")
    )


def parse_posted(value: str | int | float | None) -> datetime | None:
    """Posting time as an aware UTC datetime; sources send ISO strings, epoch seconds, or epoch milliseconds."""
    if value is None or value == "":
        return None
    if isinstance(value, str) and value.strip().isdigit():
        value = int(value)
    if isinstance(value, int | float):
        seconds = value / 1000 if value > 1e11 else value
        return datetime.fromtimestamp(seconds, UTC)
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt.astimezone(UTC) if dt.tzinfo else dt.replace(tzinfo=UTC)


def dedupe_key(company: str, title: str) -> tuple[str, str]:
    return company.lower(), re.sub(r"\W+", "", title.lower())
