"""BTC Puzzle module: key-range math, live progress fetch, and local resumable progress.

Scope is the public Bitcoin Puzzle challenge (puzzle numbers 1..160). Addresses
come from the live public listing, never from user input.

Progress is persisted in state.json under "puzzleProgress" so a run resumes
from where it stopped and never re-scans ranges already covered.
"""
from __future__ import annotations

import html as html_lib
import json
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Any

MIN_PUZZLE = 1
MAX_PUZZLE = 160
LIVE_URL = "https://btcpuzzle.info/"
PUZZLE_ALL_API = "https://btcpuzzle.info/api/puzzle/all"
FETCH_TIMEOUT_S = 15
CACHE_TTL_S = 300


# ---------------------------------------------------------------- key ranges

@dataclass(frozen=True)
class KeyRange:
    puzzle: int
    start: int  # inclusive
    end: int    # inclusive

    @property
    def size(self) -> int:
        return self.end - self.start + 1


def validate_puzzle_number(n: Any) -> int:
    if not isinstance(n, int) or isinstance(n, bool):
        raise ValueError("puzzle number must be an integer")
    if not (MIN_PUZZLE <= n <= MAX_PUZZLE):
        raise ValueError(f"puzzle number must be between {MIN_PUZZLE} and {MAX_PUZZLE}")
    return n


def key_range(n: int) -> KeyRange:
    """Private-key range for puzzle n: [2^(n-1), 2^n - 1]."""
    n = validate_puzzle_number(n)
    return KeyRange(puzzle=n, start=1 << (n - 1), end=(1 << n) - 1)


def split_range(r: KeyRange, chunk_size: int) -> list[KeyRange]:
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive")
    out: list[KeyRange] = []
    cur = r.start
    while cur <= r.end:
        nxt = min(cur + chunk_size - 1, r.end)
        out.append(KeyRange(puzzle=r.puzzle, start=cur, end=nxt))
        cur = nxt + 1
    return out


# ----------------------------------------------- scanned-interval bookkeeping

def merge_intervals(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """Merge overlapping or adjacent closed intervals [a, b]."""
    items = sorted((a, b) for a, b in intervals if a <= b)
    merged: list[tuple[int, int]] = []
    for a, b in items:
        if merged and a <= merged[-1][1] + 1:
            merged[-1] = (merged[-1][0], max(merged[-1][1], b))
        else:
            merged.append((a, b))
    return merged


def subtract_intervals(
    r: KeyRange, scanned: list[tuple[int, int]]
) -> list[tuple[int, int]]:
    """Return the parts of r that are NOT covered by scanned intervals."""
    gaps: list[tuple[int, int]] = []
    cur = r.start
    for a, b in merge_intervals(scanned):
        if b < cur or a > r.end:
            continue
        if a > cur:
            gaps.append((cur, min(a - 1, r.end)))
        cur = max(cur, b + 1)
        if cur > r.end:
            break
    if cur <= r.end:
        gaps.append((cur, r.end))
    return gaps


# ----------------------------------------------------------- live progress

_cache: dict[str, Any] = {"ts": 0.0, "data": None}


def _html_to_text(page: str) -> str:
    """Strip markup so the text-oriented status regexes survive HTML layout changes."""
    without_blocks = re.sub(r"<(script|style)[^>]*>[\s\S]*?</\1>", " ", page, flags=re.I)
    return re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", without_blocks))).strip()


def _parse_live_page(text: str) -> dict[str, Any]:
    """Fallback: extract per-puzzle status from the public page text.

    Conservative: any field that cannot be parsed is omitted rather than guessed.
    """
    plain = _html_to_text(text)
    info: dict[str, Any] = {"puzzles": {}, "source": LIVE_URL}
    solved = set()
    for match in re.finditer(r"Puzzle\s+(\d{1,3})\s+Key found\s*([\d.]+)\s*BTC", plain):
        n = int(match.group(1))
        if MIN_PUZZLE <= n <= MAX_PUZZLE:
            solved.add(n)
            info["puzzles"][str(n)] = {"solved": True, "rewardBtc": float(match.group(2))}
    scanning = re.search(r"Puzzle\s+(\d{1,3})\s+Active", plain)
    if scanning:
        n = int(scanning.group(1))
        if MIN_PUZZLE <= n <= MAX_PUZZLE:
            info["scanningNow"] = n
    pct = re.search(r"([\d.]+)%\s*Scanned\s+([\d,]+)\s+of\s+([\d,]+)\s+ranges", plain)
    if pct:
        info["scanningProgress"] = {
            "percent": float(pct.group(1)),
            "scannedRanges": int(pct.group(2).replace(",", "")),
            "totalRanges": int(pct.group(3).replace(",", "")),
        }
    info["solvedCount"] = len(solved)
    return info


_ADDR_RE = re.compile(r"^(1[1-9A-HJ-NP-Za-km-z]{25,34}|bc1[02-9ac-hj-np-z]{11,71})$")


def _fetch_text(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "CoinRecover/0.1"})
    with urllib.request.urlopen(req, timeout=FETCH_TIMEOUT_S) as resp:
        return resp.read().decode("utf-8", errors="replace")


def _parse_catalog(items: list[Any]) -> dict[str, Any]:
    """Parse the public /api/puzzle/all catalog (same site as the public page)."""
    info: dict[str, Any] = {"puzzles": {}, "source": PUZZLE_ALL_API}
    for item in items:
        if not isinstance(item, dict):
            continue
        try:
            n = validate_puzzle_number(int(item.get("code")))
        except (TypeError, ValueError):
            continue
        try:
            reward = float(item.get("reward")) if item.get("reward") not in (None, "") else None
        except (TypeError, ValueError):
            reward = None
        address = item.get("targetWalletAddress")
        info["puzzles"][str(n)] = {
            "solved": bool(item.get("isCompleted")),
            "rewardBtc": reward,
            "address": address if address and _ADDR_RE.fullmatch(str(address)) else None,
            "active": bool(item.get("isActive")),
            "percentage": float(item.get("percentage") or 0),
            "totalRanges": int(item.get("totalRanges") or 0),
            "totalScanned": int(item.get("totalScanned") or 0),
        }
    solved_count = sum(1 for n in range(MIN_PUZZLE, MAX_PUZZLE + 1)
                       if (info["puzzles"].get(str(n)) or {}).get("solved"))
    info["solvedCount"] = solved_count
    active = next((n for n in range(MIN_PUZZLE, MAX_PUZZLE + 1)
                   if (info["puzzles"].get(str(n)) or {}).get("active")
                   and not (info["puzzles"].get(str(n)) or {}).get("solved")), None)
    if active is None:
        active = next((n for n in range(MIN_PUZZLE, MAX_PUZZLE + 1)
                       if (info["puzzles"].get(str(n)) or {}).get("active")), None)
    if active is not None:
        entry = info["puzzles"][str(active)]
        info["scanningNow"] = active
        scanned = entry["totalScanned"] or int(entry["percentage"] / 100.0 * entry["totalRanges"])
        info["scanningProgress"] = {
            "percent": entry["percentage"],
            "scannedRanges": scanned,
            "totalRanges": entry["totalRanges"],
        }
    return info


def fetch_live_progress(force: bool = False) -> dict[str, Any]:
    """Fetch current public progress. Uses a short cache; falls back to last good data."""
    now = time.time()
    if not force and _cache["data"] is not None and now - _cache["ts"] < CACHE_TTL_S:
        return {**_cache["data"], "fromCache": True, "ok": True}
    errors: list[str] = []
    try:
        items = json.loads(_fetch_text(PUZZLE_ALL_API))
        if not isinstance(items, list):
            raise ValueError("unexpected puzzle catalog payload")
        data = _parse_catalog(items)
        data["fetchedAt"] = int(now)
        _cache.update(ts=now, data=data)
        return {**data, "fromCache": False, "ok": True}
    except Exception as exc:  # noqa: BLE001 - HTML fallback below
        errors.append(str(exc))
    try:
        data = _parse_live_page(_fetch_text(LIVE_URL))
        data["fetchedAt"] = int(now)
        _cache.update(ts=now, data=data)
        return {**data, "fromCache": False, "ok": True}
    except Exception as exc:  # noqa: BLE001 - cached fallback below
        errors.append(str(exc))
    error = "; ".join(errors)
    if _cache["data"] is not None:
        return {**_cache["data"], "fromCache": True, "ok": False, "error": error}
    return {"ok": False, "error": error, "puzzles": {}, "fromCache": False}


def fetch_puzzle_address(n: int) -> str | None:
    """Return a public puzzle address without ever accepting one from the user.

    Uses the cached public catalog first, refreshes it once when needed, then
    falls back to the puzzle detail page's data-copy attribute.
    """
    n = validate_puzzle_number(n)

    def from_cache() -> str | None:
        entry = ((_cache.get("data") or {}).get("puzzles") or {}).get(str(n)) or {}
        address = entry.get("address")
        return address if address and _ADDR_RE.fullmatch(str(address)) else None

    cached = from_cache()
    if cached:
        return cached
    if _cache["data"] is None:
        fetch_live_progress(force=True)
        cached = from_cache()
        if cached:
            return cached
    try:
        text = _fetch_text(f"https://btcpuzzle.info/puzzles/{n}")
    except (urllib.error.URLError, TimeoutError, OSError):
        return None
    match = re.search(r"Wallet address[\s\S]{0,600}?data-copy=\"([^\"]+)\"", text)
    if not match:
        match = re.search(r"Wallet address[\s\S]{0,600}?title=\"([^\"]+)\"", text)
    if match and _ADDR_RE.fullmatch(match.group(1)):
        return match.group(1)
    return None


# ------------------------------------------------------- local progress store

@dataclass
class PuzzleProgress:
    puzzle: int
    scanned: list[tuple[int, int]] = field(default_factory=list)
    status: str = "idle"  # idle | running | paused | found | exhausted
    foundKeyHex: str | None = None
    updatedAt: int = 0

    def to_json(self) -> dict[str, Any]:
        return {
            "puzzle": self.puzzle,
            "scanned": [[a, b] for a, b in merge_intervals(self.scanned)],
            "status": self.status,
            "foundKeyHex": self.foundKeyHex,
            "updatedAt": self.updatedAt,
        }

    @classmethod
    def from_json(cls, d: dict[str, Any]) -> "PuzzleProgress":
        return cls(
            puzzle=int(d["puzzle"]),
            scanned=[(int(a), int(b)) for a, b in d.get("scanned", [])],
            status=str(d.get("status", "idle")),
            foundKeyHex=d.get("foundKeyHex"),
            updatedAt=int(d.get("updatedAt", 0)),
        )


def get_progress(state: dict[str, Any], n: int) -> PuzzleProgress:
    store = state.setdefault("puzzleProgress", {})
    raw = store.get(str(validate_puzzle_number(n)))
    if raw:
        return PuzzleProgress.from_json(raw)
    return PuzzleProgress(puzzle=n)


def save_progress(state: dict[str, Any], p: PuzzleProgress) -> None:
    p.updatedAt = int(time.time())
    state.setdefault("puzzleProgress", {})[str(p.puzzle)] = p.to_json()


def next_unscanned_chunk(
    state: dict[str, Any], n: int, chunk_size: int
) -> KeyRange | None:
    """The next chunk of puzzle n that has not been scanned locally.

    Returns None when the whole range is already covered (exhausted).
    """
    p = get_progress(state, n)
    gaps = subtract_intervals(key_range(n), p.scanned)
    if not gaps:
        return None
    a, b = gaps[0]
    return KeyRange(puzzle=n, start=a, end=min(a + chunk_size - 1, b))


def mark_scanned(state: dict[str, Any], chunk: KeyRange) -> PuzzleProgress:
    p = get_progress(state, chunk.puzzle)
    p.scanned = merge_intervals(p.scanned + [(chunk.start, chunk.end)])
    save_progress(state, p)
    return p
