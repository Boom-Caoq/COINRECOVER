from __future__ import annotations

import os
import time
from datetime import datetime, timezone
from typing import Any

import psutil

_START_TIME = time.monotonic()

# Prime cpu_percent once so first read is meaningful
psutil.cpu_percent(interval=None)


def get_system_metrics() -> dict[str, Any]:
    mem = psutil.virtual_memory()
    cpu_pct = psutil.cpu_percent(interval=None)
    return {
        "cpuPercent": round(float(cpu_pct), 1),
        "memoryPercent": round(float(mem.percent), 1),
        "memoryUsedGb": round(mem.used / (1024**3), 2),
        "memoryTotalGb": round(mem.total / (1024**3), 2),
        "logicalCores": psutil.cpu_count(logical=True) or os.cpu_count() or 1,
        "physicalCores": psutil.cpu_count(logical=False) or psutil.cpu_count(logical=True) or 1,
        "pythonPid": os.getpid(),
        "uptimeSeconds": int(time.monotonic() - _START_TIME),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
