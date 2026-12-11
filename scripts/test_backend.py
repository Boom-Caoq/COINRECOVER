from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = PROJECT_ROOT / "python_backend"
BTCRECOVER_DIR = PROJECT_ROOT / "engine" / "btcrecover"

sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(BTCRECOVER_DIR))

from fastapi.testclient import TestClient  # noqa: E402


def run_tests() -> None:
    with tempfile.TemporaryDirectory() as tmpdir:
        os.environ["COINRECOVER_DATA_DIR"] = tmpdir

        import main as backend_main  # noqa: E402
        from address_manager import analyze_and_save_address_list  # noqa: E402
        from engine_catalog import get_engine_capabilities  # noqa: E402
        from task_runner import build_cli_args  # noqa: E402

        # 1. Verify BTCRecover capabilities introspection
        caps = get_engine_capabilities()
        assert caps["btcrecoverVersion"], "Missing BTCRecover version"
        assert len(caps["seedWalletTypes"]) >= 30, f"Unexpected seed wallet count: {len(caps['seedWalletTypes'])}"
        assert any(w["id"] == "bip39" for w in caps["seedWalletTypes"])
        assert any(w["id"] == "ethereum" for w in caps["seedWalletTypes"])
        assert any(w["code"] == "zh-hans" for w in caps["wordlists"])
        print("[PASS] Engine catalog introspection:", caps["btcrecoverVersion"], len(caps["seedWalletTypes"]), "wallets")

        # 2. Verify AddressDB deduplication, validation & binary compilation
        sample_addrs = "\n".join(
            [
                "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
                "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",  # duplicate
                "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy",
                "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4",
                "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
                "0x742d35cc6634c0532925a3b844bc454e4438f44e",  # duplicate ETH case-insensitive
                "invalid_address_xyz",
            ]
        )
        summary, valid = analyze_and_save_address_list(
            name="TestAddressSet",
            raw_text=sample_addrs,
            data_dir=Path(tmpdir),
            build_binary_db=True,
        )
        assert summary["uniqueValidCount"] == 4, summary
        assert summary["duplicateCount"] == 2, summary
        assert summary["invalidCount"] == 1, summary
        assert summary["dbFilePath"] and Path(summary["dbFilePath"]).is_file(), "Binary AddressDB not compiled"
        print("[PASS] AddressDB validation, deduplication, and binary .db build")

        # 3. Verify sanitized CLI builder redacts secrets
        script, args, preview = build_cli_args(
            {
                "mode": "seedrecover",
                "walletType": "bip39",
                "targetType": "addrs",
                "addrs": ["1QLSbWFtVNnTFUq5vxDRoCpvvsSqTTS88P"],
                "mnemonicWords": ["abandon", "abandon", "?", "about"],
                "mnemonicLength": 12,
                "passphrase": "secret-passphrase",
                "typos": 1,
                "threads": 2,
            }
        )
        assert script.name == "seedrecover.py"
        assert "secret-passphrase" in args
        assert "secret-passphrase" not in " ".join(preview)
        assert "***REDACTED***" in preview
        print("[PASS] CLI builder & secret redaction")

        # 4. Verify FastAPI endpoints via TestClient
        client = TestClient(backend_main.app)
        r_health = client.get("/api/health")
        assert r_health.status_code == 200 and r_health.json()["localOnly"] is True

        r_boot = client.get("/api/bootstrap")
        assert r_boot.status_code == 200
        assert len(r_boot.json()["tasks"]) == 0  # Clean real state, zero fake tasks

        r_demo = client.post("/api/demo/load")
        assert r_demo.status_code == 200
        assert all(t["origin"] == "demo" for t in r_demo.json()["tasks"])

        r_clear = client.post("/api/demo/clear")
        assert r_clear.status_code == 200
        assert len(r_clear.json()["tasks"]) == 0
        print("[PASS] FastAPI bootstrap, demo isolation, and health endpoints")

        # 5. Verify real BTCRecover seedrecover execution via TaskManager end-to-end
        import time  # noqa: E402
        from task_runner import run_native_benchmark  # noqa: E402

        created = client.post(
            "/api/tasks",
            json={
                "autoStart": True,
                "config": {
                    "name": "E2E BIP39 Test Vector",
                    "mode": "seedrecover",
                    "walletType": "bip39",
                    "targetType": "addrs",
                    "addrs": ["1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA"],
                    "addrLimit": 1,
                    "mnemonicWords": [
                        "abndon",
                        "abandon",
                        "abandon",
                        "abandon",
                        "abandon",
                        "abandon",
                        "abandon",
                        "abandon",
                        "abandon",
                        "abandon",
                        "abandon",
                        "about",
                    ],
                    "mnemonicLength": 12,
                    "wordlistLanguage": "en",
                    "typos": 1,
                    "threads": 2,
                    "skipPreStart": True,
                },
            },
        )
        assert created.status_code == 200, created.text
        task_id = created.json()["id"]

        deadline = time.monotonic() + 30
        final_task = None
        while time.monotonic() < deadline:
            tasks_resp = client.get("/api/tasks").json()
            match = next((x for x in tasks_resp if x["id"] == task_id), None)
            if match and match["status"] in ("found", "not_found", "error", "stopped"):
                final_task = match
                break
            time.sleep(0.3)

        assert final_task is not None, "Task timed out"
        assert final_task["status"] == "found", final_task
        assert (
            final_task["resultSecret"]
            == "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"
        ), final_task
        print("[PASS] End-to-end BTCRecover seedrecover task execution & match verification")

        # 6. Verify native BTCRecover benchmark runner
        bmk = run_native_benchmark("bip39", 2, 2)
        assert bmk["speedPerSec"] > 0, bmk
        print(f"[PASS] Native BTCRecover benchmark: {bmk['speedPerSec']} keys/s")


if __name__ == "__main__":
    run_tests()
