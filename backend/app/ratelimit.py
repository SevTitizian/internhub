"""A small in-memory sliding-window rate limiter for login and sign-up.

In-memory is enough for one server process; with several instances this would move to Redis.
"""

import math
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status


class RateLimiter:
    def __init__(self, limit: int, window_seconds: float, clock=time.monotonic):
        self.limit, self.window, self.clock = limit, window_seconds, clock
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        """Count one attempt for key; raise 429 if it is over the limit."""
        now = self.clock()
        with self._lock:
            hits = self._hits[key]
            while hits and hits[0] <= now - self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                retry = math.ceil(hits[0] + self.window - now)
                raise HTTPException(
                    status.HTTP_429_TOO_MANY_REQUESTS,
                    "Too many attempts. Try again later.",
                    headers={"Retry-After": str(retry)},
                )
            hits.append(now)
            if len(self._hits) > 10_000:  # drop idle keys so memory stays bounded
                for k in [k for k, v in self._hits.items() if not v or v[-1] <= now - self.window]:
                    del self._hits[k]

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


def client_ip(request: Request) -> str:
    # Behind Render's proxy, uvicorn --proxy-headers puts the real client address here.
    return request.client.host if request.client else "unknown"


# Per IP and email, so one attacker can't lock a victim out from everywhere, and per IP overall.
login_per_account = RateLimiter(limit=10, window_seconds=15 * 60)
login_per_ip = RateLimiter(limit=50, window_seconds=15 * 60)
register_per_ip = RateLimiter(limit=10, window_seconds=60 * 60)
# Reset emails: few per address (so nobody can flood someone's inbox), more per IP.
forgot_per_account = RateLimiter(limit=3, window_seconds=60 * 60)
forgot_per_ip = RateLimiter(limit=10, window_seconds=60 * 60)
ALL = (login_per_account, login_per_ip, register_per_ip, forgot_per_account, forgot_per_ip)
