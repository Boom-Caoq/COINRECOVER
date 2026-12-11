from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any

import psutil

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def resolve_data_dir() -> Path:
    custom = os.environ.get("COINRECOVER_DATA_DIR")
    if custom:
        p = Path(custom)
    else:
        p = PROJECT_ROOT / "data"
    p.mkdir(parents=True, exist_ok=True)
    return p


class LocalStateStore:
    def __init__(self, data_dir: Path | None = None) -> None:
        self.data_dir = data_dir or resolve_data_dir()
        self.state_file = self.data_dir / "state.json"
        self._save_lock = threading.Lock()
        self.state: dict[str, Any] = self._load()

    def _default_state(self) -> dict[str, Any]:
        logical = psutil.cpu_count(logical=True) or 4
        return {
            "settings": {
                "locale": "zh-CN",
                "themeContrast": "standard",
                "defaultThreads": logical,
                "defaultMaxEtaHours": 168,
                "dataDirectory": str(self.data_dir),
                "demoModeEnabled": False,
                "maskSensitiveValues": True,
                "autoRefreshMs": 1500,
            },
            "activeAddressDbId": None,
            "addressDbs": [],
            "tasks": [],
            "benchmarks": [],
            "logs": [],
            "puzzleProgress": {},
        }

    def _load(self) -> dict[str, Any]:
        default = self._default_state()
        if not self.state_file.is_file():
            return default
        try:
            loaded = json.loads(self.state_file.read_text(encoding="utf-8"))
            if not isinstance(loaded, dict):
                return default
            merged = default
            for key in default:
                if key in loaded:
                    if isinstance(default[key], dict) and isinstance(loaded[key], dict):
                        merged[key] = {**default[key], **loaded[key]}
                    else:
                        merged[key] = loaded[key]
            # Normalize any tasks that were running before app exit to paused
            for task in merged.get("tasks", []):
                if task.get("status") == "running":
                    task["status"] = "paused"
            for entry in merged.get("puzzleProgress", {}).values():
                if isinstance(entry, dict) and entry.get("status") == "running":
                    entry["status"] = "paused"
            return merged
        except Exception:
            return default

    def save(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        with self._save_lock:
            tmp = self.state_file.with_name(f"{self.state_file.name}.{threading.get_ident()}.tmp")
            tmp.write_text(json.dumps(self.state, ensure_ascii=False, indent=2), encoding="utf-8")
            tmp.replace(self.state_file)

    def add_log(
        self,
        level: str,
        message_key: str,
        params: dict[str, Any] | None = None,
        origin: str = "live",
        raw_detail: str | None = None,
    ) -> dict[str, Any]:
        from datetime import datetime, timezone
        import uuid

        entry = {
            "id": f"log-{uuid.uuid4().hex[:10]}",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": level,
            "origin": origin,
            "messageKey": message_key,
            "params": params or {},
            "rawDetail": raw_detail,
        }
        logs = self.state.setdefault("logs", [])
        logs.insert(0, entry)
        if len(logs) > 500:
            del logs[500:]
        self.save()
        return entry
