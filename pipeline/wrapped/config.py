"""Load config.yaml with safe defaults."""

from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]


def load_config(path: Path | None, warnings: list[str]) -> dict:
    if path is None:
        path = ROOT / "config.yaml"
        if not path.exists():
            warnings.append("config.yaml not found, using config.yaml.example")
            path = ROOT / "config.yaml.example"
    with open(path, encoding="utf-8") as f:
        cfg = yaml.safe_load(f) or {}
    cfg.setdefault("year", 2026)
    cfg.setdefault("timezone", "UTC")
    cfg.setdefault("language", "auto")
    cfg.setdefault("anonymize_contacts", True)
    return cfg
