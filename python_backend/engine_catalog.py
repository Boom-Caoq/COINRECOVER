from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

import psutil

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BTCRECOVER_DIR = PROJECT_ROOT / "engine" / "btcrecover"

if str(BTCRECOVER_DIR) not in sys.path:
    sys.path.insert(0, str(BTCRECOVER_DIR))


def _load_derivation_path_files() -> dict[str, list[str]]:
    path_dir = BTCRECOVER_DIR / "derivationpath-lists"
    result: dict[str, list[str]] = {}
    if not path_dir.is_dir():
        return result
    for txt_file in sorted(path_dir.glob("*.txt")):
        lines: list[str] = []
        for raw_line in txt_file.read_text(encoding="utf-8", errors="replace").splitlines():
            stripped = raw_line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            path_part = stripped.split("#", 1)[0].strip()
            if path_part:
                lines.append(path_part)
        result[txt_file.stem] = lines
    return result


def _scan_wordlists() -> list[dict[str, str]]:
    wl_dir = BTCRECOVER_DIR / "btcrecover" / "wordlists"
    items: list[dict[str, str]] = []
    if not wl_dir.is_dir():
        return items
    for file_path in sorted(wl_dir.glob("*.txt")):
        name = file_path.name
        if name.startswith("bip39-"):
            code = name[len("bip39-") : -len(".txt")]
            items.append({"code": code, "filename": name, "kind": "bip39"})
        elif name.startswith("electrum"):
            items.append({"code": name[:-4], "filename": name, "kind": "electrum"})
        else:
            items.append({"code": name[:-4], "filename": name, "kind": "other"})
    return items


def _categorize_wallet(wallet_id: str) -> tuple[str, bool, bool, bool, list[str]]:
    utxo_ids = {
        "bip39",
        "electrum1",
        "electrum2",
        "aezeed",
        "bitcoinj",
        "bch",
        "dash",
        "dogecoin",
        "vertcoin",
        "litecoin",
        "monacoin",
        "digibyte",
        "groestlecoin",
    }
    evm_ids = {"ethereum", "ethereumvalidator"}
    if wallet_id in evm_ids:
        return ("evm", True, True, False, ["m/44'/60'/0'", "m/44'/60'/0'/0"])
    if wallet_id == "polkadotsubstrate":
        return ("altcoin", True, False, True, ["//hard/soft"])
    if wallet_id == "slip39seed":
        return ("utxo", True, False, False, [])
    if wallet_id in {"blockchainlegacymnemonic", "blockchainpasswordv2", "blockchainpasswordv3"}:
        return ("legacy", True, False, False, [])
    if wallet_id in utxo_ids:
        defaults = (
            ["m/44'/0'/0'/0", "m/49'/0'/0'/0", "m/84'/0'/0'/0", "m/86'/0'/0'/0"]
            if wallet_id == "bip39"
            else []
        )
        return ("utxo", True, wallet_id not in {"electrum1"}, wallet_id == "bip39", defaults)
    return ("altcoin", True, True, False, [])


def get_engine_capabilities() -> dict[str, Any]:
    derivation_files = _load_derivation_path_files()
    wordlists = _scan_wordlists()

    # Check crypto/AES backends strictly as implemented in BTCRecover
    coincurve_ok = False
    pycryptodome_ok = False
    opencl_ok = False
    crypto_backend = "pure-python"
    aes_backend = "pure-python"
    btcr_version = "unknown"

    try:
        import coincurve  # noqa: F401
        coincurve_ok = True
        crypto_backend = "coincurve"
    except Exception:
        pass

    try:
        from Crypto.Cipher import AES  # noqa: F401
        pycryptodome_ok = True
        aes_backend = "pycryptodome"
    except Exception:
        pass

    try:
        import pyopencl  # noqa: F401
        opencl_ok = True
    except Exception:
        opencl_ok = False

    seed_wallets: list[dict[str, Any]] = []
    password_formats: list[str] = []

    try:
        from btcrecover.btcrseed import _engine as seed_engine
        from btcrecover.btcrpass import _engine as pass_engine

        btcr_version = getattr(seed_engine, "__version__", "1.13.0-CryptoGuide")
        for cls, desc in getattr(seed_engine, "selectable_wallet_classes", []):
            wid = cls.__name__.replace("Wallet", "", 1).lower()
            cat, supports_mnemonic, supports_bip32, supports_sub, default_paths = _categorize_wallet(wid)
            seed_wallets.append(
                {
                    "id": wid,
                    "className": cls.__name__,
                    "label": desc,
                    "category": cat,
                    "supportsMnemonic": supports_mnemonic,
                    "supportsBip32Path": supports_bip32,
                    "supportsSubstratePath": supports_sub,
                    "supportsAddressFormats": supports_bip32 and wid == "bip39",
                    "defaultPaths": default_paths,
                    "notes": desc,
                }
            )

        for cls in getattr(pass_engine, "wallet_types", []):
            password_formats.append(cls.__name__.replace("Wallet", "", 1))
    except Exception:
        pass

    return {
        "btcrecoverVersion": btcr_version,
        "pythonVersion": sys.version.split()[0],
        "cryptoBackend": crypto_backend,
        "aesBackend": aes_backend,
        "coincurveAvailable": coincurve_ok,
        "pycryptodomeAvailable": pycryptodome_ok,
        "psutilAvailable": True,
        "openclAvailable": opencl_ok,
        "logicalCores": psutil.cpu_count(logical=True) or os.cpu_count() or 1,
        "physicalCores": psutil.cpu_count(logical=False) or psutil.cpu_count(logical=True) or 1,
        "seedWalletTypes": seed_wallets,
        "passwordWalletFormats": password_formats,
        "wordlists": wordlists,
        "derivationPathFiles": derivation_files,
    }
