from __future__ import annotations

import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from address_manager import analyze_and_save_address_list, compile_btcrecover_addressdb
from engine_catalog import get_engine_capabilities
from storage import LocalStateStore
from system_monitor import get_system_metrics
from task_runner import BTCRECOVER_DIR, TaskManager, build_cli_args, run_native_benchmark

BTCRECOVER_LIB = BTCRECOVER_DIR / "lib"

app = FastAPI(title="CoinRecover Local Bridge", version="0.1.0")

# Strictly local desktop origins only
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:1420",
        "http://localhost:1420",
        "http://127.0.0.1:18421",
        "http://localhost:18421",
        "http://127.0.0.1:18422",
        "http://localhost:18422",
        "http://127.0.0.1:18423",
        "http://localhost:18423",
        "http://127.0.0.1:18424",
        "http://localhost:18424",
        "http://127.0.0.1:18425",
        "http://localhost:18425",
        "http://127.0.0.1:18431",
        "http://localhost:18431",
        "http://127.0.0.1:18432",
        "http://localhost:18432",
        "http://127.0.0.1:18433",
        "http://localhost:18433",
        "http://127.0.0.1:18434",
        "http://localhost:18434",
        "http://127.0.0.1:18435",
        "http://localhost:18435",
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
        "null",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

store = LocalStateStore()
task_manager = TaskManager(store)
_caps_cache = get_engine_capabilities()
try:
    from puzzle_routes import register_puzzle_routes
    register_puzzle_routes(app, store)
except Exception as exc:  # keep core backend running if puzzle deps are missing
    store.add_log("warning", "log.puzzleDisabled", {"detail": str(exc)})

store.add_log(
    "info",
    "log.backendStarted",
    {
        "version": _caps_cache["btcrecoverVersion"],
        "cores": _caps_cache["logicalCores"],
    },
)


class AddressImportRequest(BaseModel):
    name: str
    rawText: str
    sourcePath: str = "manual-input"
    buildBinaryDb: bool = False


class AddressFileImportRequest(BaseModel):
    name: str
    filePath: str
    buildBinaryDb: bool = False


class BenchmarkRequest(BaseModel):
    walletType: str = "bip39"
    durationSeconds: int = 5
    threads: int = 4


class CreateTaskRequest(BaseModel):
    config: dict[str, Any]
    autoStart: bool = False


# Bech32 excludes b/i/o/1 from its data charset; a stray 'b' inside a long
# bc1/ltc1/tb1-style string is what surfaces from the engine as the cryptic
# "Character '98' not found in codebase" (98 == ord('b')). Validate addresses
# up front and reject them with a human-readable message instead.
_BECH32_HRPS = ("bc1", "tb1", "ltc1", "tltc1")


def _describe_address_error(addr: str) -> dict[str, Any]:
    """Return structured error info instead of hardcoded Chinese text."""
    stripped = addr.strip()
    lowered = stripped.lower()
    if len(stripped) != len(addr):
        return {"key": "err.addrWhitespace"}
    if any(lowered.startswith(h) for h in _BECH32_HRPS):
        bad = [c for c in stripped[stripped.find("1") + 1:] if c in "bio1"]
        if bad:
            bad_chars = "、".join(repr(c) for c in bad[:5])
            return {"key": "err.addrBech32InvalidChars", "params": {"chars": bad_chars}}
        return {"key": "err.addrBech32Invalid"}
    if stripped.startswith("0x"):
        return {"key": "err.addrEvmInvalidFormat"}
    if any(c.isspace() for c in stripped):
        return {"key": "err.addrInternalWhitespace"}
    return {"key": "err.addrUnrecognizedFormat"}


def _validate_addresses(config: dict[str, Any]) -> None:
    """Validate addresses for both seedrecover and btcrecover modes.
    
    EVM (0x...) addresses should be excluded from BTC format validation.
    BTC addresses should be checked against Base58/Bech32 encoding.
    """
    import re as _re
    
    # Get addresses from config (both seedrecover and btcrecover modes)
    addresses = []
    mode = config.get("mode", "seedrecover")
    
    if mode == "seedrecover":
        target_type = config.get("targetType", "addrs")
        if target_type == "addrs":
            addresses = [a for a in (config.get("addrs") or []) if str(a).strip()]
    elif mode == "btcrecover":
        # btcrecover uses addresses for bip39_passphrase and brainwallet modes
        pw_mode = config.get("passwordTargetMode", "wallet")
        if pw_mode in ["bip39_passphrase", "brainwallet"]:
            addresses = [a for a in (config.get("addrs") or []) if str(a).strip()]
    
    if not addresses:
        return
    
    wallet_type = str(config.get("walletType") or "").strip().lower()
    evm_types = {"ethereum", "evm", "ethereumvalidator"}

    # EVM (0x...) addresses are hex, not Base58/Bech32. Passing them to a BTC
    # wallet type is what makes the engine crash with
    # "Character '98' not found in codebase". Handle them before the BTC checks.
    for addr in addresses:
        a = str(addr).strip()
        if not a.lower().startswith("0x"):
            continue
        short = f"{a[:24]}{'…' if len(a) > 24 else ''}"
        if not _re.fullmatch(r"0x[0-9a-fA-F]{40}", a):
            error_info = {"key": "err.addrEvmInvalidLength", "params": {"addr": short}}
            if _re.fullmatch(r"0x[0-9a-fA-F]{64}", a):
                error_info = {"key": "err.addrEvmLooksLikeHash", "params": {"addr": short}}
            raise HTTPException(
                status_code=422,
                detail=error_info
            )
        # For btcrecover mode, check if it's being used with a non-EVM wallet type
        if mode == "seedrecover" and wallet_type not in evm_types:
            raise HTTPException(
                status_code=422,
                detail={
                    "key": "err.addrEvmWrongWalletType",
                    "params": {"addr": short, "walletType": wallet_type or "未选择"}
                }
            )
        # For btcrecover mode with bip39_passphrase, we can't check wallet_type,
        # but we should warn if EVM address is used with BTC-oriented password recovery
        elif mode == "btcrecover":
            # bip39_passphrase is typically for BTC/ETH, brainwallet could be anything
            # We'll allow EVM addresses for both modes as they're valid targets
            pass
    
    # Filter out EVM addresses for BTC validation
    btc_addresses = [a for a in addresses if not str(a).strip().lower().startswith("0x")]
    if not btc_addresses:
        return
    
    sys.path.insert(0, str(BTCRECOVER_LIB))
    sys.path.insert(0, str(BTCRECOVER_DIR))
    from lib.bitcoinlib_mod import encoding as btc_encoding

    for addr in btc_addresses:
        addr = str(addr).strip()
        ok = False
        try:
            btc_encoding.addr_base58_to_pubkeyhash(addr, True)
            ok = True
        except Exception:
            pass
        if not ok:
            try:
                btc_encoding.addr_bech32_to_pubkeyhash(addr, prefix=None, include_witver=False, as_hex=True)
                ok = True
            except Exception:
                pass
        if not ok:
            error_info = _describe_address_error(addr)
            # Add addr parameter to error info
            if "params" not in error_info:
                error_info["params"] = {}
            error_info["params"]["addr"] = f"{addr[:24]}{'…' if len(addr) > 24 else ''}"
            raise HTTPException(
                status_code=422,
                detail=error_info,
            )


class SettingsUpdateRequest(BaseModel):
    settings: dict[str, Any]


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"ok": True, "localOnly": True, "bind": "127.0.0.1"}


@app.get("/api/bootstrap")
def bootstrap() -> dict[str, Any]:
    return {
        "capabilities": _caps_cache,
        "metrics": get_system_metrics(),
        "settings": store.state["settings"],
        "activeAddressDbId": store.state.get("activeAddressDbId"),
        "addressDbs": store.state.get("addressDbs", []),
        "tasks": task_manager.list_tasks(),
        "benchmarks": store.state.get("benchmarks", []),
        "logs": store.state.get("logs", []),
    }


@app.get("/api/metrics")
def metrics() -> dict[str, Any]:
    return get_system_metrics()


@app.get("/api/capabilities")
def capabilities() -> dict[str, Any]:
    return _caps_cache


@app.post("/api/cli-preview")
def cli_preview(config: dict[str, Any]) -> dict[str, Any]:
    _, _, preview = build_cli_args(config)
    return {"cliPreview": preview}


@app.post("/api/addressdb/import")
def import_address_db(req: AddressImportRequest) -> dict[str, Any]:
    if not req.rawText.strip():
        raise HTTPException(status_code=400, detail="err.addressListEmpty")
    try:
        summary, _ = analyze_and_save_address_list(
            name=req.name,
            raw_text=req.rawText,
            data_dir=store.data_dir,
            source_path=req.sourcePath,
            build_binary_db=req.buildBinaryDb,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    store.state.setdefault("addressDbs", []).insert(0, summary)
    store.state["activeAddressDbId"] = summary["id"]
    store.save()
    store.add_log(
        "success",
        "log.addressDbImported",
        {
            "name": summary["name"],
            "valid": summary["uniqueValidCount"],
            "dups": summary["duplicateCount"],
            "invalid": summary["invalidCount"],
        },
    )
    if summary.get("dbFilePath"):
        store.add_log(
            "info",
            "log.addressDbBinaryBuilt",
            {"name": summary["name"], "path": summary["dbFilePath"]},
        )
    return summary


@app.post("/api/addressdb/import-file")
def import_address_db_file(req: AddressFileImportRequest) -> dict[str, Any]:
    p = Path(req.filePath)
    if not p.is_file():
        raise HTTPException(status_code=404, detail={"key": "err.fileNotFound"})
    text = p.read_text(encoding="utf-8", errors="replace")
    return import_address_db(
        AddressImportRequest(
            name=req.name or p.stem,
            rawText=text,
            sourcePath=str(p),
            buildBinaryDb=req.buildBinaryDb,
        )
    )


@app.post("/api/addressdb/{db_id}/build-binary")
def build_binary_db(db_id: str) -> dict[str, Any]:
    target = None
    for item in store.state.get("addressDbs", []):
        if item["id"] == db_id:
            target = item
            break
    if not target:
        raise HTTPException(status_code=404, detail={"key": "err.addressDbNotFound"})
    clean_txt = Path(target.get("cleanTxtPath") or "")
    if not clean_txt.is_file():
        raise HTTPException(status_code=400, detail={"key": "err.cleanTxtNotFound"})
    out_db = clean_txt.with_suffix(".db")
    try:
        built_path = compile_btcrecover_addressdb(clean_txt, out_db)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    target["dbFilePath"] = built_path
    store.save()
    store.add_log("success", "log.addressDbBinaryBuilt", {"name": target["name"], "path": built_path})
    return target


@app.post("/api/addressdb/{db_id}/activate")
def activate_address_db(db_id: str) -> dict[str, Any]:
    for item in store.state.get("addressDbs", []):
        if item["id"] == db_id:
            store.state["activeAddressDbId"] = db_id
            store.save()
            return {"activeAddressDbId": db_id}
    raise HTTPException(status_code=404, detail="AddressDB not found")


@app.get("/api/addressdb/{db_id}/export")
def export_address_db_txt(db_id: str) -> dict[str, Any]:
    for item in store.state.get("addressDbs", []):
        if item["id"] == db_id:
            clean_txt = Path(item.get("cleanTxtPath") or "")
            if clean_txt.is_file():
                return {"filename": f"{item['name']}.txt", "content": clean_txt.read_text(encoding="utf-8")}
            return {"filename": f"{item['name']}.txt", "content": "\n".join(item.get("sampleValid", []))}
    raise HTTPException(status_code=404, detail="AddressDB not found")


@app.delete("/api/addressdb/{db_id}")
def delete_address_db(db_id: str) -> dict[str, Any]:
    store.state["addressDbs"] = [x for x in store.state.get("addressDbs", []) if x["id"] != db_id]
    if store.state.get("activeAddressDbId") == db_id:
        store.state["activeAddressDbId"] = None
    store.save()
    return {"ok": True}


@app.get("/api/tasks")
def list_tasks() -> list[dict[str, Any]]:
    return task_manager.list_tasks()


@app.post("/api/tasks")
def create_task(req: CreateTaskRequest) -> dict[str, Any]:
    _validate_addresses(req.config)
    return task_manager.create_task(req.config, auto_start=req.autoStart)


@app.post("/api/tasks/{task_id}/start")
def start_task(task_id: str) -> dict[str, Any]:
    try:
        return task_manager.start_task(task_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"key": "err.taskNotFound"}) from exc


@app.post("/api/tasks/{task_id}/pause")
def pause_task(task_id: str) -> dict[str, Any]:
    try:
        return task_manager.pause_task(task_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"key": "err.taskNotFound"}) from exc


@app.post("/api/tasks/{task_id}/stop")
def stop_task(task_id: str) -> dict[str, Any]:
    try:
        return task_manager.stop_task(task_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail={"key": "err.taskNotFound"}) from exc


@app.delete("/api/tasks/{task_id}")
def delete_task(task_id: str) -> dict[str, Any]:
    task_manager.delete_task(task_id)
    return {"ok": True}


@app.post("/api/benchmark")
def run_benchmark(req: BenchmarkRequest) -> dict[str, Any]:
    try:
        res = run_native_benchmark(req.walletType, req.durationSeconds, req.threads)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    benchmarks = store.state.setdefault("benchmarks", [])
    benchmarks.insert(0, res)
    if len(benchmarks) > 30:
        del benchmarks[30:]
    store.save()
    store.add_log(
        "success",
        "log.benchmarkCompleted",
        {"walletType": res["walletType"], "threads": res["threads"], "speed": res["speedPerSec"]},
    )
    return res


@app.put("/api/settings")
def update_settings(req: SettingsUpdateRequest) -> dict[str, Any]:
    current = store.state.setdefault("settings", {})
    current.update(req.settings)
    store.save()
    store.add_log(
        "info",
        "log.settingsUpdated",
        {"locale": current.get("locale", "zh-CN"), "threads": current.get("defaultThreads", 4)},
    )
    return current


@app.get("/api/logs")
def get_logs() -> list[dict[str, Any]]:
    return store.state.get("logs", [])


@app.delete("/api/logs")
def clear_logs() -> dict[str, Any]:
    store.state["logs"] = []
    store.save()
    return {"ok": True}


@app.post("/api/demo/load")
def load_demo_data() -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    # Remove any previous demo items first so there is no duplication
    store.state["tasks"] = [t for t in store.state.get("tasks", []) if t.get("origin") != "demo"]
    store.state["addressDbs"] = [d for d in store.state.get("addressDbs", []) if d.get("origin") != "demo"]

    demo_db = {
        "id": "adb-demo-001",
        "name": "Demo BTC & ETH Sample List",
        "sourcePath": "demo://sample-addresses.txt",
        "dbFilePath": None,
        "totalLines": 14,
        "uniqueValidCount": 10,
        "duplicateCount": 2,
        "invalidCount": 2,
        "formatCounts": {
            "btc_p2pkh": 3,
            "btc_p2sh": 2,
            "btc_bech32": 2,
            "btc_taproot": 1,
            "eth_evm": 2,
            "other_supported": 0,
        },
        "sampleValid": [
            "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
            "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4",
            "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
        ],
        "sampleInvalid": [
            {"line": 8, "value": "invalid-btc-sample", "reasonCode": "unrecognized_format"},
            {"line": 12, "value": "0x12345", "reasonCode": "unrecognized_format"},
        ],
        "createdAt": now,
        "origin": "demo",
    }

    demo_tasks = [
        {
            "id": "tsk-demo-001",
            "name": "Sample BTC BIP39 12-Word Typo Check",
            "mode": "seedrecover",
            "walletType": "bip39",
            "status": "paused",
            "origin": "demo",
            "progressPercent": 42.5,
            "testedCount": 85000,
            "totalEstimate": 200000,
            "speedPerSec": 1840.5,
            "elapsedSeconds": 46,
            "etaSeconds": 62,
            "skipCheckpoint": 85000,
            "createdAt": now,
            "startedAt": now,
            "finishedAt": None,
            "cliPreview": ["seedrecover.py", "--wallet-type", "bip39", "--mnemonic", "***REDACTED***", "--typos", "1"],
            "config": {
                "name": "Sample BTC BIP39 12-Word Typo Check",
                "mode": "seedrecover",
                "walletType": "bip39",
                "targetType": "addrs",
                "addrs": ["bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"],
                "mnemonicLength": 12,
                "threads": 4,
            },
            "resultSecret": None,
            "errorCode": None,
            "errorDetail": None,
            "rawOutputTail": ["[DEMO] Sample progress telemetry line (not executing real wallet data)."],
        },
        {
            "id": "tsk-demo-002",
            "name": "Sample ETH Standard Derivation Verification",
            "mode": "seedrecover",
            "walletType": "ethereum",
            "status": "found",
            "origin": "demo",
            "progressPercent": 100.0,
            "testedCount": 2048,
            "totalEstimate": 2048,
            "speedPerSec": 2150.0,
            "elapsedSeconds": 3,
            "etaSeconds": 0,
            "skipCheckpoint": 2048,
            "createdAt": now,
            "startedAt": now,
            "finishedAt": now,
            "cliPreview": ["seedrecover.py", "--wallet-type", "ethereum", "--mnemonic", "***REDACTED***"],
            "config": {
                "name": "Sample ETH Standard Derivation Verification",
                "mode": "seedrecover",
                "walletType": "ethereum",
                "targetType": "addrs",
                "addrs": ["0x742d35Cc6634C0532925a3b844Bc454e4438f44e"],
                "mnemonicLength": 12,
                "threads": 4,
            },
            "resultSecret": "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
            "errorCode": None,
            "errorDetail": None,
            "rawOutputTail": ["[DEMO] Sample test vector completed."],
        },
    ]

    store.state["addressDbs"].insert(0, demo_db)
    store.state["tasks"] = [*demo_tasks, *store.state.get("tasks", [])]
    store.state["settings"]["demoModeEnabled"] = True
    store.save()
    store.add_log("info", "log.demoDataLoaded", {}, origin="demo")
    return bootstrap()


@app.post("/api/demo/clear")
def clear_demo_data() -> dict[str, Any]:
    store.state["tasks"] = [t for t in store.state.get("tasks", []) if t.get("origin") != "demo"]
    store.state["addressDbs"] = [d for d in store.state.get("addressDbs", []) if d.get("origin") != "demo"]
    store.state["logs"] = [l for l in store.state.get("logs", []) if l.get("origin") != "demo"]
    if store.state.get("activeAddressDbId") == "adb-demo-001":
        store.state["activeAddressDbId"] = None
    store.state["settings"]["demoModeEnabled"] = False
    store.save()
    store.add_log("info", "log.demoDataCleared", {}, origin="live")
    return bootstrap()


if __name__ == "__main__":
    host = os.environ.get("COINRECOVER_HOST", "127.0.0.1")
    port = int(os.environ.get("COINRECOVER_PORT", "18420"))
    uvicorn.run(app, host=host, port=port, log_level="warning")
