from __future__ import annotations

import re
import subprocess
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BTCRECOVER_DIR = PROJECT_ROOT / "engine" / "btcrecover"

BASE58_RE = re.compile(r"^[123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz]+$")
BECH32_BODY_RE = re.compile(r"^[qpzry9x8gf2tvdw0s3jn54khce6mua7l]+$")
ETH_RE = re.compile(r"^0x[0-9a-fA-F]{40}$")


def classify_address(addr: str) -> tuple[bool, str, str]:
    """Validate and classify an address string.

    Returns (is_valid, format_bucket, reason_code).
    """
    value = addr.strip()
    if not value:
        return (False, "invalid", "empty")

    if ETH_RE.match(value):
        return (True, "eth_evm", "ok")

    lower = value.lower()
    if lower.startswith("bc1q") and 42 <= len(lower) <= 62 and BECH32_BODY_RE.match(lower[4:]):
        return (True, "btc_bech32", "ok")
    if lower.startswith("bc1p") and len(lower) == 62 and BECH32_BODY_RE.match(lower[4:]):
        return (True, "btc_taproot", "ok")
    if lower.startswith("ltc1") and 43 <= len(lower) <= 63 and BECH32_BODY_RE.match(lower[4:]):
        return (True, "other_supported", "ok")

    if value.startswith("1") and 26 <= len(value) <= 35 and BASE58_RE.match(value):
        return (True, "btc_p2pkh", "ok")
    if value.startswith("3") and 26 <= len(value) <= 35 and BASE58_RE.match(value):
        return (True, "btc_p2sh", "ok")

    # Other BTCRecover-supported formats: BCH CashAddr, LTC, DOGE, DASH, XRP, XLM, TRX, ADA, SOL, XTZ
    if lower.startswith("bitcoincash:q") or lower.startswith("bitcoincash:p"):
        return (True, "other_supported", "ok")
    if (value[0] in {"L", "M", "D", "A", "9", "X", "7", "r", "T"} and 26 <= len(value) <= 36 and BASE58_RE.match(value)):
        return (True, "other_supported", "ok")
    if value.startswith("G") and len(value) == 56 and value.isalnum():
        return (True, "other_supported", "ok")
    if lower.startswith("addr1") and len(lower) >= 50:
        return (True, "other_supported", "ok")
    if lower.startswith(("tz1", "tz2", "tz3")) and len(value) == 36 and BASE58_RE.match(value):
        return (True, "other_supported", "ok")
    if 32 <= len(value) <= 44 and BASE58_RE.match(value):
        return (True, "other_supported", "ok")

    return (False, "invalid", "unrecognized_format")


def analyze_and_save_address_list(
    name: str,
    raw_text: str,
    data_dir: Path,
    source_path: str = "manual-input",
    build_binary_db: bool = False,
) -> tuple[dict[str, Any], list[str]]:
    addr_dir = data_dir / "address_dbs"
    addr_dir.mkdir(parents=True, exist_ok=True)

    db_id = f"adb-{uuid.uuid4().hex[:10]}"
    seen: set[str] = set()
    unique_valid: list[str] = []
    invalid_samples: list[dict[str, Any]] = []

    format_counts = {
        "btc_p2pkh": 0,
        "btc_p2sh": 0,
        "btc_bech32": 0,
        "btc_taproot": 0,
        "eth_evm": 0,
        "other_supported": 0,
    }

    total_lines = 0
    duplicate_count = 0
    invalid_count = 0

    for line_no, raw_line in enumerate(raw_text.splitlines(), start=1):
        cleaned = raw_line.strip()
        if not cleaned or cleaned.startswith("#"):
            continue
        # Support CSV by taking the first comma/whitespace token
        token = cleaned.split(",")[0].strip().split()[0].strip()
        if not token:
            continue
        total_lines += 1

        is_valid, bucket, reason = classify_address(token)
        if not is_valid:
            invalid_count += 1
            if len(invalid_samples) < 25:
                invalid_samples.append({"line": line_no, "value": token[:80], "reasonCode": reason})
            continue

        dedup_key = token.lower() if bucket in {"eth_evm", "btc_bech32", "btc_taproot"} else token
        if dedup_key in seen:
            duplicate_count += 1
            continue

        seen.add(dedup_key)
        unique_valid.append(token)
        format_counts[bucket] += 1

    clean_txt_path = addr_dir / f"{db_id}.txt"
    clean_txt_path.write_text("\n".join(unique_valid) + ("\n" if unique_valid else ""), encoding="utf-8")

    db_file_path: str | None = None
    if build_binary_db and unique_valid:
        db_file_path = compile_btcrecover_addressdb(clean_txt_path, addr_dir / f"{db_id}.db")

    summary = {
        "id": db_id,
        "name": name.strip() or f"AddressDB-{db_id[-4:]}",
        "sourcePath": str(clean_txt_path) if source_path == "manual-input" else source_path,
        "cleanTxtPath": str(clean_txt_path),
        "dbFilePath": db_file_path,
        "totalLines": total_lines,
        "uniqueValidCount": len(unique_valid),
        "duplicateCount": duplicate_count,
        "invalidCount": invalid_count,
        "formatCounts": format_counts,
        "sampleValid": unique_valid[:15],
        "sampleInvalid": invalid_samples,
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "origin": "live",
    }
    return summary, unique_valid


def compile_btcrecover_addressdb(input_txt_path: Path, output_db_path: Path) -> str:
    script_path = BTCRECOVER_DIR / "create-address-db.py"
    if not script_path.is_file():
        raise FileNotFoundError(f"create-address-db.py not found at {script_path}")

    cmd = [
        sys.executable,
        str(script_path),
        "--inputlistfile",
        str(input_txt_path),
        "--dbfilename",
        str(output_db_path),
        "--dblength",
        "20",
        "--force",
        "--no-pause",
        "--no-progress",
    ]
    proc = subprocess.run(
        cmd,
        cwd=str(BTCRECOVER_DIR),
        capture_output=True,
        text=True,
        timeout=120,
    )
    if proc.returncode != 0 or not output_db_path.is_file():
        detail = (proc.stderr or proc.stdout or f"exit code {proc.returncode}").strip()
        raise RuntimeError(detail)
    return str(output_db_path)
