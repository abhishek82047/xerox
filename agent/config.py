"""Configuration and machine identity helpers for Scan2Print Windows Print Agent."""

import json
import os
import platform
import uuid
from pathlib import Path

APP_NAME = "Scan2PrintAgent"
AGENT_VERSION = "1.0.0"

def _resolve_data_dir() -> Path:
    env_dir = os.environ.get("SCAN2PRINT_AGENT_DATA_DIR")
    if env_dir:
        p = Path(env_dir)
        p.mkdir(parents=True, exist_ok=True)
        return p
    preferred = Path(os.environ.get("LOCALAPPDATA", Path.home())) / APP_NAME
    try:
        preferred.mkdir(parents=True, exist_ok=True)
        return preferred
    except PermissionError:
        fallback = Path(__file__).resolve().parent / ".agent_data"
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback


DATA_DIR = _resolve_data_dir()

CONFIG_PATH = DATA_DIR / "config.json"
DB_PATH = DATA_DIR / "agent_state.db"
TEMP_DIR = DATA_DIR / "temp_docs"
TEMP_DIR.mkdir(parents=True, exist_ok=True)


def get_machine_fingerprint() -> str:
    node = uuid.getnode()
    return f"{platform.node()}-{node:012x}"


def load_config() -> dict:
    if CONFIG_PATH.exists():
        try:
            return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {
        "server_url": os.environ.get("SCAN2PRINT_SERVER_URL", "http://localhost:3000"),
        "shop_id": "",
        "shop_name": "Not Paired",
        "device_id": "",
        "device_token": "",
        "default_printer": "",
        "simulation_mode": True,
        "auto_start": False,
        "poll_interval_sec": 3,
    }


def save_config(cfg: dict) -> None:
    CONFIG_PATH.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
