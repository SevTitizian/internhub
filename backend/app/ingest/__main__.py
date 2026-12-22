"""Run one ingestion pass:  python -m app.ingest"""

import logging
import sys
import time

from app.db import SessionLocal
from app.ingest.pipeline import run

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)

start = time.perf_counter()
with SessionLocal() as db:
    r = run(db)
logging.info(
    "fetched=%d kept=%d created=%d updated=%d closed=%d failed=%s in %.1fs",
    r.fetched,
    r.kept,
    r.created,
    r.updated,
    r.closed,
    r.failed_sources or "none",
    time.perf_counter() - start,
)

if r.kept == 0:
    sys.exit("No postings kept; every source may be failing")  # fail the scheduled run so it gets noticed
