"""FastAPI routes for the BTC Puzzle tab.

Mounted from main.py via register_puzzle_routes(app, store). Keeps main.py small
and isolates the puzzle feature.

Scope: public Bitcoin Puzzle numbers 1..160. Addresses come from the live public
listing; users cannot supply arbitrary addresses.
"""
from __future__ import annotations

import threading
import time
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

import puzzle as pz
import puzzle_scan as scan


class PuzzleStartRequest(BaseModel):
    backend: str = "cpu"
    chunkSize: int = scan.DEFAULT_CHUNK
    threads: int = 1


class _Runner:
    """One background run per puzzle at a time."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.threads: dict[int, threading.Thread] = {}
        self.stops: dict[int, threading.Event] = {}
        self.stats: dict[int, dict[str, Any]] = {}

    def is_running(self, n: int) -> bool:
        t = self.threads.get(n)
        return bool(t and t.is_alive())


_runner = _Runner()


def _public_puzzle_info(n: int, live: dict[str, Any]) -> dict[str, Any]:
    kr = pz.key_range(n)
    live_p = (live.get("puzzles") or {}).get(str(n), {})
    return {
        "puzzle": n,
        "rangeStartHex": hex(kr.start),
        "rangeEndHex": hex(kr.end),
        "keyspaceSize": kr.size,
        "solvedOnChain": bool(live_p.get("solved", False)),
        "rewardBtc": live_p.get("rewardBtc"),
    }


def _local_view(state: dict[str, Any], n: int) -> dict[str, Any]:
    p = pz.get_progress(state, n)
    kr = pz.key_range(n)
    scanned_total = sum(b - a + 1 for a, b in pz.merge_intervals(p.scanned))
    return {
        "status": p.status,
        "scannedKeys": scanned_total,
        "scannedPercent": round(100.0 * scanned_total / kr.size, 6) if kr.size else 0.0,
        "scannedIntervals": [[a, b] for a, b in pz.merge_intervals(p.scanned)],
        "foundKeyHex": p.foundKeyHex,
        "updatedAt": p.updatedAt,
    }


def register_puzzle_routes(app: FastAPI, store: Any) -> None:
    @app.get("/api/puzzles")
    def list_puzzles() -> dict[str, Any]:
        live = pz.fetch_live_progress()
        items = []
        for n in range(pz.MIN_PUZZLE, pz.MAX_PUZZLE + 1):
            info = _public_puzzle_info(n, live)
            info["local"] = _local_view(store.state, n)
            info["running"] = _runner.is_running(n)
            items.append(info)
        return {
            "ok": bool(live.get("ok", False)),
            "fromCache": bool(live.get("fromCache", False)),
            "fetchedAt": live.get("fetchedAt"),
            "error": live.get("error"),
            "solvedCount": live.get("solvedCount"),
            "scanningNow": live.get("scanningNow"),
            "scanningProgress": live.get("scanningProgress"),
            "puzzles": items,
        }

    @app.post("/api/puzzles/{n}/start")
    def start_puzzle(n: int, req: PuzzleStartRequest) -> dict[str, Any]:
        try:
            pz.validate_puzzle_number(n)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail={"key": "err.puzzleInvalidNumber", "params": {"detail": str(exc)}})
        if req.backend not in ("cpu", "gpu"):
            raise HTTPException(status_code=422, detail={"key": "err.puzzleInvalidBackend", "params": {"backend": req.backend}})
        if req.backend == "gpu":
            raise HTTPException(status_code=422, detail={"key": "err.puzzleGpuUnavailable"})
        if req.chunkSize <= 0 or req.chunkSize > (1 << 32):
            raise HTTPException(status_code=422, detail={"key": "err.puzzleInvalidChunk"})

        # Always refresh the live status before starting.
        live = pz.fetch_live_progress(force=True)
        live_p = (live.get("puzzles") or {}).get(str(n), {})
        already_solved = bool(live_p.get("solved"))

        address = pz.fetch_puzzle_address(n)
        if not address:
            raise HTTPException(status_code=503, detail={"key": "err.puzzleAddressUnavailable", "params": {"puzzle": n}})

        with _runner.lock:
            if _runner.is_running(n):
                raise HTTPException(status_code=409, detail={"key": "err.puzzleAlreadyRunning", "params": {"puzzle": n}})
            stop = threading.Event()
            _runner.stops[n] = stop
            _runner.stats[n] = {
                "keysChecked": 0,
                "keysPerSec": 0.0,
                "startedAt": time.time(),
                "threads": req.threads,
            }

            def on_progress(data: dict[str, Any]) -> None:
                _runner.stats[n].update(keysChecked=data["keysChecked"], keysPerSec=data["keysPerSec"])

            def worker() -> None:
                try:
                    result = scan.run_puzzle(
                        store.state,
                        store.save,
                        n,
                        address,
                        req.backend,
                        stop,
                        on_progress,
                        chunk_size=req.chunkSize,
                        threads=req.threads,
                    )
                    store.add_log("info", "log.puzzleFinished", {"puzzle": n, "status": result["status"]})
                except Exception as exc:  # noqa: BLE001 - log and surface, never crash the server
                    store.add_log("error", "log.puzzleFailed", {"puzzle": n, "detail": str(exc)})

            t = threading.Thread(target=worker, name=f"puzzle-{n}", daemon=True)
            _runner.threads[n] = t
            t.start()

        store.add_log("info", "log.puzzleStarted", {"puzzle": n, "backend": req.backend})
        return {
            "ok": True,
            "puzzle": n,
            "address": address,
            "alreadySolved": already_solved,
            "live": {"fromCache": live.get("fromCache", False)},
        }

    @app.post("/api/puzzles/{n}/pause")
    def pause_puzzle(n: int) -> dict[str, Any]:
        try:
            pz.validate_puzzle_number(n)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail={"key": "err.puzzleInvalidNumber", "params": {"detail": str(exc)}})
        stop = _runner.stops.get(n)
        if not stop or not _runner.is_running(n):
            if _local_view(store.state, n).get("status") == "found":
                return {"ok": True, "puzzle": n, "status": "found"}
            raise HTTPException(status_code=404, detail={"key": "err.puzzleNotRunning", "params": {"puzzle": n}})
        stop.set()
        store.add_log("info", "log.puzzlePaused", {"puzzle": n})
        return {"ok": True, "puzzle": n}

    @app.get("/api/puzzles/{n}/status")
    def puzzle_status(n: int) -> dict[str, Any]:
        try:
            pz.validate_puzzle_number(n)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail={"key": "err.puzzleInvalidNumber", "params": {"detail": str(exc)}})
        stats = _runner.stats.get(n, {})
        started = stats.get("startedAt")
        return {
            "puzzle": n,
            "running": _runner.is_running(n),
            "keysChecked": stats.get("keysChecked", 0),
            "keysPerSec": stats.get("keysPerSec", 0.0),
            "threads": stats.get("threads", 0) if _runner.is_running(n) else 0,
            "elapsedSec": round(time.time() - started, 1) if started and _runner.is_running(n) else 0,
            "local": _local_view(store.state, n),
        }
