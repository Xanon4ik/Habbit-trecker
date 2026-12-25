"""Configuration constants for HabitTracker."""

from pathlib import Path
import os

BASE_DIR: Path = Path(__file__).resolve().parent.parent
STATIC_DIR: Path = BASE_DIR / "static"
DATA_DIR: Path = BASE_DIR / "data"
DB_PATH: Path = Path(os.environ.get("HABIT_DB_PATH", str(DATA_DIR / "habit_tracker.db")))

DEFAULT_HOST: str = "0.0.0.0"
DEFAULT_PORT: int = int(os.environ.get("PORT", "8765"))

VALID_HABIT_TYPES: tuple[str, ...] = ("build", "quit")
VALID_ENTRY_STATES: tuple[str, ...] = ("done", "missed", "relapse", "skipped", "cleared")
