from __future__ import annotations

import hashlib
import json
import os
import re
import signal
import subprocess
import sys
import threading
import time
import unicodedata
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from storage import LocalStateStore

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BTCRECOVER_DIR = PROJECT_ROOT / "engine" / "btcrecover"

RATE_RE = re.compile(r"([0-9][0-9,]*\.?[0-9]*)\s*(?:passwords|seeds|keys)/s", re.IGNORECASE)
COUNT_PAIR_RE = re.compile(r"([0-9][0-9,]*)\s+of\s+([0-9][0-9,]*)", re.IGNORECASE)
PCT_RE = re.compile(r"(\d{1,3}(?:\.\d+)?)\s*%")
ETA_RE = re.compile(r"ETA:\s*([0-9:dhms ]+)", re.IGNORECASE)
INTERRUPTED_RE = re.compile(r"Interrupted after finishing password #\s*(\d+)", re.IGNORECASE)
PERF_RE = re.compile(
    r"Performance test completed:\s*([0-9,]+)\s*passwords in\s*([0-9.]+)s\s*\(([0-9.,]+)\s*passwords/s\)",
    re.IGNORECASE,
)


def _clean_int(val: str) -> int:
    return int(val.replace(",", "").strip())


def _clean_float(val: str) -> float:
    return float(val.replace(",", "").strip())


def _parse_eta_seconds(eta_text: str) -> int | None:
    text = eta_text.strip()
    parts = text.split(":")
    try:
        if len(parts) == 3:
            h, m, s = int(parts[0]), int(parts[1]), int(parts[2])
            return h * 3600 + m * 60 + s
        if len(parts) == 2:
            m, s = int(parts[0]), int(parts[1])
            return m * 60 + s
    except ValueError:
        return None
    return None


def _bip39_checksum_valid(indices: list[int]) -> bool:
    bits = "".join(format(i, "011b") for i in indices)
    total = len(bits)
    if total not in (132, 165, 198, 231, 264):
        return False
    checksum_bits = total // 33
    entropy_bits = total - checksum_bits
    entropy = int(bits[:entropy_bits], 2).to_bytes(entropy_bits // 8, "big")
    expected = int(bits[entropy_bits:], 2)
    return hashlib.sha256(entropy).digest()[0] >> (8 - checksum_bits) == expected


def _guess_wordlist_language(mnemonic_words: list[str], wallet_type: str) -> str | None:
    """Pick a wordlist code when the UI is set to "auto".

    BTCRecover refuses ambiguous guesses (e.g. en vs fr for the standard
    abandon/about vector). Use the BIP39 checksum to disambiguate when the
    mnemonic is complete, otherwise fall back to a clear hit-count winner.
    """
    known = [
        unicodedata.normalize("NFC", str(word).strip().lower())
        for word in mnemonic_words
        if str(word).strip() and str(word).strip() != "?"
    ]
    if not known:
        return "en"

    prefix = "electrum1" if wallet_type == "electrum1" else "bip39"
    wordlist_dir = BTCRECOVER_DIR / "btcrecover" / "wordlists"
    candidates: dict[str, dict[str, int]] = {}
    hits: dict[str, int] = {}
    for path in sorted(wordlist_dir.glob(f"{prefix}-*.txt")):
        code = path.stem[len(prefix) + 1:]
        if code.endswith("-firstfour"):
            continue
        words = [
            unicodedata.normalize("NFC", line.strip().lower())
            for line in path.read_text(encoding="utf-8-sig").splitlines()
            if line.strip()
        ]
        index = {word: i for i, word in enumerate(words)}
        count = sum(1 for word in known if word in index)
        if count:
            hits[code] = count
        if all(word in index for word in known):
            candidates[code] = index

    if not candidates:
        return None
    if len(candidates) == 1:
        return next(iter(candidates))

    if prefix == "bip39" and all(str(word).strip() != "?" for word in mnemonic_words):
        for code, index in candidates.items():
            if _bip39_checksum_valid([index[word] for word in known]):
                return code

    ranked = sorted(hits.items(), key=lambda item: item[1], reverse=True)
    if len(ranked) >= 2 and ranked[0][1] - ranked[1][1] >= 0.2 * len(mnemonic_words):
        return ranked[0][0]
    return None


def build_cli_args(config: dict[str, Any], skip_override: int | None = None) -> tuple[Path, list[str], list[str]]:
    """Build exact BTCRecover CLI arguments and a sanitized preview list."""
    mode = config.get("mode", "seedrecover")
    script = BTCRECOVER_DIR / ("seedrecover.py" if mode == "seedrecover" else "btcrecover.py")
    args: list[str] = ["--json", "--dsw"]
    preview: list[str] = [script.name, "--json", "--dsw"]

    if mode == "seedrecover":
        args.extend(["--no-gui", "--no-pause"])
        preview.extend(["--no-gui", "--no-pause"])

        wallet_type = str(config.get("walletType") or "").strip()
        if wallet_type == "slip39seed":
            args.append("--slip39")
            preview.append("--slip39")
        elif wallet_type and config.get("targetType") != "wallet":
            args.extend(["--wallet-type", wallet_type])
            preview.extend(["--wallet-type", wallet_type])

        target_type = config.get("targetType", "addrs")
        if target_type == "wallet" and config.get("walletFilePath"):
            args.extend(["--wallet", str(config["walletFilePath"])])
            preview.extend(["--wallet", str(config["walletFilePath"])])
        elif target_type == "mpk" and config.get("mpk"):
            args.extend(["--mpk", str(config["mpk"]).strip()])
            preview.extend(["--mpk", str(config["mpk"]).strip()])
        elif target_type == "addressdb" and config.get("addressDbPath"):
            args.extend(["--addressdb", str(config["addressDbPath"])])
            preview.extend(["--addressdb", str(config["addressDbPath"])])
        elif config.get("addrs"):
            addr_list = [str(a).strip() for a in config["addrs"] if str(a).strip()]
            if addr_list:
                args.append("--addrs")
                args.extend(addr_list)
                preview.append("--addrs")
                preview.extend(addr_list)

        mnemonic_words = [str(w).strip() or "?" for w in (config.get("mnemonicWords") or [])]
        if mnemonic_words:
            mnemonic_str = " ".join(mnemonic_words)
            args.extend(["--mnemonic", mnemonic_str])
            preview.extend(["--mnemonic", "***REDACTED***"])

        if config.get("mnemonicLength"):
            flag = "--share-length" if wallet_type == "slip39seed" else "--mnemonic-length"
            args.extend([flag, str(int(config["mnemonicLength"]))])
            preview.extend([flag, str(int(config["mnemonicLength"]))])

        lang = str(config.get("wordlistLanguage") or "").strip().lower()
        # Older saved tasks may store a language name instead of BTCRecover's code.
        lang_aliases = {"english": "en", "en-us": "en", "en_us": "en"}
        lang = lang_aliases.get(lang, lang)
        if (not lang or lang == "auto") and mnemonic_words and wallet_type != "slip39seed":
            guessed = _guess_wordlist_language(mnemonic_words, wallet_type)
            if guessed:
                lang = guessed
        if lang and lang != "auto":
            args.extend(["--language", lang])
            preview.extend(["--language", lang])

        if config.get("passphrase"):
            args.extend(["--passphrase-arg", str(config["passphrase"])])
            preview.extend(["--passphrase-arg", "***REDACTED***"])
        elif config.get("passphraseListPath"):
            args.extend(["--passphrase-list", str(config["passphraseListPath"])])
            preview.extend(["--passphrase-list", str(config["passphraseListPath"])])

        bip32_paths = [str(p).strip() for p in (config.get("bip32Paths") or []) if str(p).strip()]
        if bip32_paths:
            args.append("--bip32-path")
            args.extend(bip32_paths)
            preview.append("--bip32-path")
            preview.extend(bip32_paths)

        sub_paths = [str(p).strip() for p in (config.get("substratePaths") or []) if str(p).strip()]
        if sub_paths:
            args.append("--substrate-path")
            args.extend(sub_paths)
            preview.append("--substrate-path")
            preview.extend(sub_paths)

        if config.get("addrLimit"):
            args.extend(["--addr-limit", str(int(config["addrLimit"]))])
            preview.extend(["--addr-limit", str(int(config["addrLimit"]))])
        if config.get("addrStartIndex"):
            args.extend(["--addr-start-index", str(int(config["addrStartIndex"]))])
            preview.extend(["--addr-start-index", str(int(config["addrStartIndex"]))])
        if config.get("checkChangeAddresses") is False:
            args.append("--no-check-change-addresses")
            preview.append("--no-check-change-addresses")

        btc_formats = config.get("btcFormats") or {}
        format_flags = [
            ("bip44", "--force-bip44", "--disable-bip44"),
            ("p2sh", "--force-p2sh", "--disable-p2sh"),
            ("bip84", "--force-bip84", "--disable-bip84"),
            ("p2tr", "--force-p2tr", "--disable-p2tr"),
        ]
        for key, force_flag, disable_flag in format_flags:
            mode_val = btc_formats.get(key, "auto")
            if mode_val == "force":
                args.append(force_flag)
                preview.append(force_flag)
            elif mode_val == "disable":
                args.append(disable_flag)
                preview.append(disable_flag)

        if config.get("typos") is not None and int(config["typos"]) >= 0:
            args.extend(["--typos", str(int(config["typos"]))])
            preview.extend(["--typos", str(int(config["typos"]))])
        if config.get("bigTypos") is not None and int(config["bigTypos"]) > 0:
            args.extend(["--big-typos", str(int(config["bigTypos"]))])
            preview.extend(["--big-typos", str(int(config["bigTypos"]))])
        if config.get("minTypos") is not None and int(config["minTypos"]) > 0:
            args.extend(["--min-typos", str(int(config["minTypos"]))])
            preview.extend(["--min-typos", str(int(config["minTypos"]))])
        if config.get("closeMatch") is not None:
            args.extend(["--close-match", str(float(config["closeMatch"]))])
            preview.extend(["--close-match", str(float(config["closeMatch"]))])
        if config.get("wordSwaps") is not None and int(config["wordSwaps"]) > 0:
            args.extend(["--transform-wordswaps", str(int(config["wordSwaps"]))])
            preview.extend(["--transform-wordswaps", str(int(config["wordSwaps"]))])
        if config.get("trezorMistakes") is not None and int(config["trezorMistakes"]) > 0:
            args.extend(["--transform-trezor-common-mistakes", str(int(config["trezorMistakes"]))])
            preview.extend(["--transform-trezor-common-mistakes", str(int(config["trezorMistakes"]))])
        if config.get("tokenListPath"):
            args.extend(["--tokenlist", str(config["tokenListPath"])])
            preview.extend(["--tokenlist", str(config["tokenListPath"])])
            if config.get("keepTokensOrder"):
                args.append("--keep-tokens-order")
                preview.append("--keep-tokens-order")
    else:
        pw_mode = config.get("passwordTargetMode", "wallet")
        if pw_mode == "wallet" and config.get("walletFilePath"):
            args.extend(["--wallet", str(config["walletFilePath"])])
            preview.extend(["--wallet", str(config["walletFilePath"])])
        elif pw_mode == "bip39_passphrase":
            args.append("--bip39")
            preview.append("--bip39")
            mnemonic_words = [str(w).strip() for w in (config.get("mnemonicWords") or []) if str(w).strip()]
            if mnemonic_words:
                args.extend(["--mnemonic", " ".join(mnemonic_words)])
                preview.extend(["--mnemonic", "***REDACTED***"])
            if config.get("addrs"):
                addr_list = [str(a).strip() for a in config["addrs"] if str(a).strip()]
                if addr_list:
                    args.append("--addrs")
                    args.extend(addr_list)
                    preview.append("--addrs")
                    preview.extend(addr_list)
            elif config.get("mpk"):
                args.extend(["--mpk", str(config["mpk"]).strip()])
                preview.extend(["--mpk", str(config["mpk"]).strip()])
        elif pw_mode == "brainwallet":
            args.append("--brainwallet")
            preview.append("--brainwallet")
            if config.get("addrs"):
                addr_list = [str(a).strip() for a in config["addrs"] if str(a).strip()]
                if addr_list:
                    args.append("--addrs")
                    args.extend(addr_list)
                    preview.append("--addrs")
                    preview.extend(addr_list)
        elif pw_mode == "bip38":
            if config.get("bip38Privkey"):
                args.extend(["--bip38-enc-privkey", str(config["bip38Privkey"]).strip()])
                preview.extend(["--bip38-enc-privkey", "***REDACTED***"])
            if config.get("bip38Currency"):
                args.extend(["--bip38-currency", str(config["bip38Currency"]).strip()])
                preview.extend(["--bip38-currency", str(config["bip38Currency"]).strip()])

        if config.get("passwordListPath"):
            args.extend(["--passwordlist", str(config["passwordListPath"])])
            preview.extend(["--passwordlist", str(config["passwordListPath"])])
        elif config.get("tokenListPath"):
            args.extend(["--tokenlist", str(config["tokenListPath"])])
            preview.extend(["--tokenlist", str(config["tokenListPath"])])

    if config.get("threads"):
        args.extend(["--threads", str(int(config["threads"]))])
        preview.extend(["--threads", str(int(config["threads"]))])

    skip_val = skip_override if skip_override is not None else int(config.get("skip") or 0)
    if skip_val > 0:
        args.extend(["--skip", str(skip_val)])
        preview.extend(["--skip", str(skip_val)])

    if config.get("maxEtaHours"):
        args.extend(["--max-eta", str(int(config["maxEtaHours"]))])
        preview.extend(["--max-eta", str(int(config["maxEtaHours"]))])

    dup_lvl = int(config.get("noDupchecks") or 0)
    if dup_lvl > 0:
        flag = "-" + ("d" * min(dup_lvl, 4))
        args.append(flag)
        preview.append(flag)

    if config.get("skipPreStart"):
        args.append("--skip-pre-start")
        preview.append("--skip-pre-start")

    if config.get("enableOpencl"):
        args.append("--enable-opencl")
        preview.append("--enable-opencl")

    return script, args, preview


class TaskManager:
    def __init__(self, store: LocalStateStore) -> None:
        self.store = store
        self._lock = threading.RLock()
        self._processes: dict[str, subprocess.Popen[str]] = {}
        self._pause_flags: set[str] = set()
        self._stop_flags: set[str] = set()

    def list_tasks(self) -> list[dict[str, Any]]:
        with self._lock:
            return list(self.store.state.get("tasks", []))

    def get_task(self, task_id: str) -> dict[str, Any] | None:
        with self._lock:
            for task in self.store.state.get("tasks", []):
                if task["id"] == task_id:
                    return task
            return None

    def create_task(self, config: dict[str, Any], auto_start: bool = False) -> dict[str, Any]:
        task_id = f"tsk-{uuid.uuid4().hex[:10]}"
        _, _, preview = build_cli_args(config)
        now = datetime.now(timezone.utc).isoformat()
        task = {
            "id": task_id,
            "name": str(config.get("name") or f"Recovery-{task_id[-4:]}").strip(),
            "mode": config.get("mode", "seedrecover"),
            "walletType": config.get("walletType", "bip39"),
            "status": "queued",
            "origin": "live",
            "progressPercent": 0.0,
            "testedCount": int(config.get("skip") or 0),
            "totalEstimate": None,
            "speedPerSec": 0.0,
            "elapsedSeconds": 0,
            "etaSeconds": None,
            "skipCheckpoint": int(config.get("skip") or 0),
            "createdAt": now,
            "startedAt": None,
            "finishedAt": None,
            "cliPreview": preview,
            "config": config,
            "resultSecret": None,
            "errorCode": None,
            "errorDetail": None,
            "rawOutputTail": [],
        }
        with self._lock:
            self.store.state.setdefault("tasks", []).insert(0, task)
            self.store.save()
        self.store.add_log(
            "info",
            "log.taskCreated",
            {"name": task["name"], "mode": task["mode"], "walletType": task["walletType"]},
        )
        if auto_start:
            return self.start_task(task_id)
        return task

    def start_task(self, task_id: str) -> dict[str, Any]:
        with self._lock:
            task = self.get_task(task_id)
            if not task:
                raise KeyError("Task not found")
            if task_id in self._processes:
                return task

            skip_val = int(task.get("skipCheckpoint") or 0)
            script, args, preview = build_cli_args(task["config"], skip_override=skip_val)
            task["cliPreview"] = preview
            task["status"] = "running"
            task["startedAt"] = task["startedAt"] or datetime.now(timezone.utc).isoformat()
            task["finishedAt"] = None
            task["errorCode"] = None
            task["errorDetail"] = None
            task["rawOutputTail"] = []
            self._pause_flags.discard(task_id)
            self._stop_flags.discard(task_id)

            env = os.environ.copy()
            env["PYTHONUNBUFFERED"] = "1"
            creationflags = 0
            if os.name == "nt":
                creationflags = subprocess.CREATE_NEW_PROCESS_GROUP

            proc = subprocess.Popen(
                [sys.executable, str(script), *args],
                cwd=str(BTCRECOVER_DIR),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                bufsize=1,
                env=env,
                creationflags=creationflags,
            )
            self._processes[task_id] = proc
            self.store.save()

        threads = task["config"].get("threads") or os.cpu_count() or 1
        if skip_val > 0:
            self.store.add_log("info", "log.taskResumed", {"name": task["name"], "skip": skip_val})
        else:
            self.store.add_log("info", "log.taskStarted", {"name": task["name"], "threads": threads})

        watcher = threading.Thread(
            target=self._watch_process, args=(task_id, proc), daemon=True
        )
        watcher.start()
        return task

    def _watch_process(self, task_id: str, proc: subprocess.Popen[str]) -> None:
        start_mono = time.monotonic()
        stdout_lines: list[str] = []
        stderr_lines: list[str] = []

        def read_stream(stream: Any, target: list[str], is_stderr: bool) -> None:
            if stream is None:
                return
            for raw in iter(stream.readline, ""):
                line = raw.rstrip("\r\n")
                if not line:
                    continue
                target.append(line)
                if is_stderr:
                    self._handle_stderr_line(task_id, line, start_mono)

        t_out = threading.Thread(target=read_stream, args=(proc.stdout, stdout_lines, False), daemon=True)
        t_err = threading.Thread(target=read_stream, args=(proc.stderr, stderr_lines, True), daemon=True)
        t_out.start()
        t_err.start()

        while proc.poll() is None:
            with self._lock:
                task = self.get_task(task_id)
                if task and task["status"] == "running":
                    task["elapsedSeconds"] = int(time.monotonic() - start_mono)
            time.sleep(0.5)

        t_out.join(timeout=2.0)
        t_err.join(timeout=2.0)

        stdout_text = "\n".join(stdout_lines).strip()
        stderr_tail = stderr_lines[-30:]

        with self._lock:
            self._processes.pop(task_id, None)
            was_paused = task_id in self._pause_flags
            was_stopped = task_id in self._stop_flags
            self._pause_flags.discard(task_id)
            self._stop_flags.discard(task_id)

            task = self.get_task(task_id)
            if not task:
                return

            task["elapsedSeconds"] = max(task["elapsedSeconds"], int(time.monotonic() - start_mono))
            if stderr_tail:
                task["rawOutputTail"] = stderr_tail

            if was_paused:
                task["status"] = "paused"
                self.store.save()
                self.store.add_log(
                    "warning",
                    "log.taskPaused",
                    {"name": task["name"], "skip": task["skipCheckpoint"]},
                )
                return

            if was_stopped:
                task["status"] = "stopped"
                task["finishedAt"] = datetime.now(timezone.utc).isoformat()
                self.store.save()
                self.store.add_log("warning", "log.taskStopped", {"name": task["name"]})
                return

            parsed = None
            for line in reversed(stdout_lines):
                try:
                    parsed = json.loads(line)
                    break
                except Exception:
                    continue

            task["finishedAt"] = datetime.now(timezone.utc).isoformat()
            if parsed and parsed.get("found"):
                secret = parsed.get("mnemonic") or parsed.get("password") or ""
                task["status"] = "found"
                task["progressPercent"] = 100.0
                task["resultSecret"] = secret
                self.store.save()
                self.store.add_log("success", "log.taskFound", {"name": task["name"]})
            elif parsed and parsed.get("status") == "not_found":
                task["status"] = "not_found"
                task["progressPercent"] = 100.0
                self.store.save()
                self.store.add_log("info", "log.taskNotFound", {"name": task["name"]})
            else:
                detail = (
                    (parsed.get("message") if parsed else None)
                    or (stderr_lines[-1] if stderr_lines else None)
                    or stdout_text
                    or f"exit code {proc.returncode}"
                )
                task["status"] = "error"
                task["errorCode"] = "err.taskStartFailed"
                task["errorDetail"] = str(detail)[:400]
                self.store.save()
                self.store.add_log(
                    "error",
                    "log.taskError",
                    {"name": task["name"], "detail": task["errorDetail"]},
                    raw_detail="\n".join(stderr_tail),
                )

    def _handle_stderr_line(self, task_id: str, line: str, start_mono: float) -> None:
        with self._lock:
            task = self.get_task(task_id)
            if not task:
                return
            tail = task.setdefault("rawOutputTail", [])
            # Avoid storing lines that might echo redacted fields; BTCRecover stderr prints progress/banners
            tail.append(line)
            if len(tail) > 40:
                del tail[: len(tail) - 40]

            task["elapsedSeconds"] = int(time.monotonic() - start_mono)

            m_rate = RATE_RE.search(line)
            if m_rate:
                task["speedPerSec"] = round(_clean_float(m_rate.group(1)), 2)

            m_counts = COUNT_PAIR_RE.search(line)
            if m_counts:
                tested = _clean_int(m_counts.group(1))
                total = _clean_int(m_counts.group(2))
                task["testedCount"] = tested
                task["totalEstimate"] = total
                task["skipCheckpoint"] = max(task["skipCheckpoint"], tested)
                if total > 0:
                    task["progressPercent"] = round(min(99.9, (tested / total) * 100.0), 2)

            m_pct = PCT_RE.search(line)
            if m_pct and task["totalEstimate"] is None:
                task["progressPercent"] = round(min(99.9, float(m_pct.group(1))), 2)

            m_eta = ETA_RE.search(line)
            if m_eta:
                eta_s = _parse_eta_seconds(m_eta.group(1))
                if eta_s is not None:
                    task["etaSeconds"] = eta_s

            m_int = INTERRUPTED_RE.search(line)
            if m_int:
                task["skipCheckpoint"] = max(task["skipCheckpoint"], int(m_int.group(1)))
                task["testedCount"] = max(task["testedCount"], task["skipCheckpoint"])

    def pause_task(self, task_id: str) -> dict[str, Any]:
        with self._lock:
            proc = self._processes.get(task_id)
            task = self.get_task(task_id)
            if not task:
                raise KeyError("Task not found")
            if proc and proc.poll() is None:
                self._pause_flags.add(task_id)
                self._interrupt_process(proc)
            else:
                task["status"] = "paused"
                self.store.save()
            return task

    def stop_task(self, task_id: str) -> dict[str, Any]:
        with self._lock:
            proc = self._processes.get(task_id)
            task = self.get_task(task_id)
            if not task:
                raise KeyError("Task not found")
            if proc and proc.poll() is None:
                self._stop_flags.add(task_id)
                self._interrupt_process(proc)
            else:
                task["status"] = "stopped"
                task["finishedAt"] = datetime.now(timezone.utc).isoformat()
                self.store.save()
            return task

    def delete_task(self, task_id: str) -> None:
        with self._lock:
            proc = self._processes.get(task_id)
            if proc and proc.poll() is None:
                self._stop_flags.add(task_id)
                self._interrupt_process(proc)
            tasks = self.store.state.get("tasks", [])
            self.store.state["tasks"] = [t for t in tasks if t["id"] != task_id]
            self.store.save()

    @staticmethod
    def _interrupt_process(proc: subprocess.Popen[str]) -> None:
        try:
            if os.name == "nt":
                proc.send_signal(signal.CTRL_BREAK_EVENT)
                try:
                    proc.wait(timeout=3.0)
                    return
                except subprocess.TimeoutExpired:
                    pass
            proc.terminate()
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass


BENCHMARK_DUMMY_ADDRS = {
    "bip39": ("12", "17GR7xWtWrfYm6y3xoZy8cXioVqBbSYcpU", "m/44'/0'/0'"),
    "electrum1": ("12", "17GR7xWtWrfYm6y3xoZy8cXioVqBbSYcpU", None),
    "electrum2": ("12", "17GR7xWtWrfYm6y3xoZy8cXioVqBbSYcpU", "m/0'"),
    "aezeed": ("24", "1Hp6UXuJjzt9eSBa9LhtW97KPb44bq4CAQ", None),
    "bitcoinj": ("12", "17GR7xWtWrfYm6y3xoZy8cXioVqBbSYcpU", None),
    "ethereum": ("12", "0x742d35Cc6634C0532925a3b844Bc454e4438f44e", "m/44'/60'/0'/0"),
    "ethereumvalidator": ("12", "0x742d35Cc6634C0532925a3b844Bc454e4438f44e", None),
    "bch": ("12", "17GR7xWtWrfYm6y3xoZy8cXioVqBbSYcpU", None),
    "ltc": ("12", "LfWkecD6Pe9qiymVjYENuYXcYpAWjU3mXw", None),
    "litecoin": ("12", "LfWkecD6Pe9qiymVjYENuYXcYpAWjU3mXw", None),
    "dogecoin": ("12", "DSTy3eptg18QWm6pCJGG4BvodSkj3KWvHx", None),
    "dash": ("12", "XekiLaxnqpFb2m4NQAEcsKutZcZgcyfo6W", None),
    "zilliqa": ("12", "zil1dcsu2uz0yczmunyk90e8g9sr5400c892yeh8fp", None),
    "cardano": ("12", "addr1qy0efqgj8vv85jlltlpjqe2sz4yuw27zqfczpcw8lavzq9flnqg3r29wezptgt8jzya9j5cya9jg4xgy3p7x9tcrqdmqfu7thk", None),
    "stacks": ("12", "SP2KJB4F9C91R3N5XSNQE0Z3G34DNJWQYTP3PBJTH", None),
}

# These wallet types derive differently from the generic BIP39 path: they do
# not accept a wordlist language and/or an address validator in the CLI.
BENCHMARK_NO_LANG = {
    "electrum1",
    "blockchainlegacymnemonic",
    "blockchainpasswordv2",
    "blockchainpasswordv3",
}
BENCHMARK_NO_ADDRS = {
    "blockchainlegacymnemonic",
    "blockchainpasswordv2",
    "blockchainpasswordv3",
}


def run_native_benchmark(wallet_type: str, duration_seconds: int, threads: int) -> dict[str, Any]:
    duration = max(2, min(int(duration_seconds), 60))
    wt = wallet_type.strip().lower() or "bip39"
    cmd = [
        sys.executable,
        str(BTCRECOVER_DIR / "seedrecover.py"),
        "--performance",
        "--performance-duration",
        str(duration),
        "--threads",
        str(max(1, int(threads))),
        "--no-eta",
        "--no-dupchecks",
        "--skip-pre-start",
        "--no-gui",
        "--no-pause",
        "--dsw",
    ]
    
    # Validate wallet type before proceeding
    evm_types = {"ethereum", "evm", "ethereumvalidator"}
    btc_types = {"bip39", "electrum1", "electrum2", "aezeed", "bitcoinj", "bch", "ltc", "litecoin", "dogecoin", "dash"}
    
    if wt == "slip39seed":
        cmd.extend(["--slip39", "--share-length", "20"])
    else:
        # Get dummy address data
        length, dummy_addr, default_path = BENCHMARK_DUMMY_ADDRS.get(
            wt, ("12", "17GR7xWtWrfYm6y3xoZy8cXioVqBbSYcpU", None)
        )
        
        # Ensure EVM addresses are only used with EVM wallet types
        if dummy_addr.startswith("0x") and wt not in evm_types:
            # Fallback to a BTC address for non-EVM wallets
            dummy_addr = "17GR7xWtWrfYm6y3xoZy8cXioVqBbSYcpU"
        
        # Ensure BTC addresses are only used with BTC wallet types  
        if not dummy_addr.startswith("0x") and wt in evm_types:
            # Fallback to an ETH address for EVM wallets
            dummy_addr = "0x742d35Cc6634C0532925a3b844Bc454e4438f44e"
        
        cmd.extend(["--wallet-type", wt, "--mnemonic-length", length])
        if wt not in BENCHMARK_NO_LANG:
            cmd.extend(["--language", "en"])
        if dummy_addr and wt not in BENCHMARK_NO_ADDRS:
            cmd.extend(["--addr-limit", "1", "--addrs", dummy_addr])
        if default_path:
            cmd.extend(["--bip32-path", default_path])

    proc = subprocess.run(
        cmd,
        cwd=str(BTCRECOVER_DIR),
        capture_output=True,
        text=True,
        timeout=duration + 45,
    )
    combined = "\n".join(filter(None, [proc.stdout, proc.stderr]))
    lines = [ln.strip() for ln in combined.splitlines() if ln.strip()]

    speed = 0.0
    m_perf = PERF_RE.search(combined)
    if m_perf:
        speed = _clean_float(m_perf.group(3))
    else:
        rates = RATE_RE.findall(combined)
        if rates:
            speed = _clean_float(rates[-1])

    if proc.returncode not in (0, 1) and speed == 0.0:
        raise RuntimeError(lines[-1] if lines else f"exit code {proc.returncode}")

    return {
        "id": f"bmk-{uuid.uuid4().hex[:8]}",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "walletType": wt,
        "threads": int(threads),
        "durationSeconds": duration,
        "speedPerSec": round(speed, 2),
        "backend": "cpu",
        "rawLines": lines[-12:],
    }
