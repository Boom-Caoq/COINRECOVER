"""Puzzle scan engine. Pluggable backends: "cpu" (implemented) and "gpu" (interface only).

CPU backend: for each private key k in a chunk, derive the compressed public key
(coincurve, secp256k1), hash160 it, and compare with the target address's hash160.
Progress is saved after every chunk so runs resume without re-scanning.
"""
from __future__ import annotations

import hashlib
import threading
import time
from typing import Any, Callable

import coincurve

from puzzle import (
    KeyRange,
    get_progress,
    key_range,
    merge_intervals,
    save_progress,
    subtract_intervals,
)

_B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
DEFAULT_CHUNK = 1 << 16
STOP_CHECK_EVERY = 1 << 12


def _ripemd160(data: bytes) -> bytes:
    try:
        return hashlib.new("ripemd160", data).digest()
    except (ValueError, hashlib.UnsupportedDigestmodError):
        from Crypto.Hash import RIPEMD160  # pycryptodome fallback

        return RIPEMD160.new(data).digest()


def b58check_hash160(address: str) -> bytes:
    """Decode a P2PKH address (version 0x00) and return its 20-byte hash160."""
    n = 0
    for ch in address:
        if ch not in _B58:
            raise ValueError("invalid base58 character in address")
        n = n * 58 + _B58.index(ch)
    raw = n.to_bytes(25, "big")
    payload, checksum = raw[:-4], raw[-4:]
    if hashlib.sha256(hashlib.sha256(payload).digest()).digest()[:4] != checksum:
        raise ValueError("address checksum mismatch")
    if payload[0] != 0x00:
        raise ValueError("only P2PKH (1...) addresses are supported by the CPU engine")
    return payload[1:]


def hash160_of_key(k: int) -> bytes:
    pub = coincurve.PublicKey.from_secret(k.to_bytes(32, "big")).format(compressed=True)
    return _ripemd160(hashlib.sha256(pub).digest())


def scan_chunk_cpu(
    chunk: KeyRange, target_h160: bytes, should_stop: Callable[[], bool]
) -> tuple[str, int | None, int]:
    """Scan one chunk. Returns (status, key_or_None, keys_checked).

    status: "found" | "none" | "stopped".
    """
    checked = 0
    for k in range(chunk.start, chunk.end + 1):
        if checked % STOP_CHECK_EVERY == 0 and should_stop():
            return "stopped", None, checked
        if hash160_of_key(k) == target_h160:
            return "found", k, checked + 1
        checked += 1
    return "none", None, checked


def run_puzzle(
    state: dict[str, Any],
    save: Callable[[], None],
    n: int,
    address: str,
    backend: str,
    stop_event: threading.Event,
    on_progress: Callable[[dict[str, Any]], None],
    chunk_size: int = DEFAULT_CHUNK,
    threads: int = 1,
) -> dict[str, Any]:
    """Run puzzle n until found, stopped, or fully covered. Resumes from saved progress.

    CPU workers claim disjoint unscanned chunks so the UI's thread count is used
    for real parallelism without ever double-scanning a key.
    """
    if backend != "cpu":
        raise NotImplementedError("GPU backend is not built yet; use cpu")
    target = b58check_hash160(address)
    size = max(1, int(chunk_size))
    worker_count = max(1, min(256, int(threads) or 1))

    p = get_progress(state, n)
    if p.foundKeyHex:
        return {"status": "found", "keysChecked": 0, "foundKeyHex": p.foundKeyHex}
    p.status = "running"
    save_progress(state, p)
    save()

    started = time.time()
    lock = threading.Lock()
    claimed: list[tuple[int, int]] = []
    stats = {"keysChecked": 0}
    total_range = key_range(n)

    def claim_chunk() -> KeyRange | None:
        with lock:
            current = get_progress(state, n)
            gaps = subtract_intervals(total_range, merge_intervals(current.scanned + claimed))
            if not gaps:
                return None
            a, b = gaps[0]
            chunk = KeyRange(puzzle=n, start=a, end=min(a + size - 1, b))
            claimed.append((chunk.start, chunk.end))
            return chunk

    def record_progress(checked: int) -> None:
        with lock:
            stats["keysChecked"] += checked
            elapsed = max(time.time() - started, 1e-9)
            on_progress(
                {
                    "puzzle": n,
                    "keysChecked": stats["keysChecked"],
                    "keysPerSec": round(stats["keysChecked"] / elapsed, 1),
                }
            )

    def finish_chunk(chunk: KeyRange, result: str, key: int | None, checked: int) -> None:
        covered_end = chunk.end if result == "none" else min(chunk.end, chunk.start + max(checked - 1, 0))
        with lock:
            current = get_progress(state, n)
            if covered_end >= chunk.start:
                current.scanned = merge_intervals(current.scanned + [(chunk.start, covered_end)])
            if result == "found" and key is not None and not current.foundKeyHex:
                current.foundKeyHex = hex(key)
                current.status = "found"
                stop_event.set()
            save_progress(state, current)
        save()
        record_progress(checked)

    def worker() -> None:
        while not stop_event.is_set():
            chunk = claim_chunk()
            if chunk is None:
                return
            result, key, checked = scan_chunk_cpu(chunk, target, stop_event.is_set)
            finish_chunk(chunk, result, key, checked)
            if result == "found":
                return

    workers = [threading.Thread(target=worker, name=f"puzzle-{n}-cpu-{i}") for i in range(worker_count)]
    for thread in workers:
        thread.start()
    for thread in workers:
        thread.join()

    with lock:
        final = get_progress(state, n)
        if final.status != "found":
            final.status = "paused" if stop_event.is_set() else "exhausted"
            save_progress(state, final)
        keys_checked = stats["keysChecked"]
        found_key = final.foundKeyHex
    save()
    return {"status": final.status, "keysChecked": keys_checked, "foundKeyHex": found_key}


def self_test() -> bool:
    """Known vector: puzzle 1 has private key 1 and address 1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH."""
    h = b58check_hash160("1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH")
    return hash160_of_key(1) == h and key_range(1).start == 1 and key_range(1).end == 1


class GpuBackendUnavailable(NotImplementedError):
    pass
