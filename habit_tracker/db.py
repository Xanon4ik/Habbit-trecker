"""SQLite persistence layer for HabitTracker."""

from __future__ import annotations

import json
import sqlite3
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from .config import DB_PATH, VALID_ENTRY_STATES, VALID_HABIT_TYPES


def get_connection(db_path: Path = DB_PATH) -> sqlite3.Connection:
    """Open a SQLite connection with row factory and foreign keys enabled."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: Path = DB_PATH) -> None:
    """Create tables if needed and seed 3 sample habits on first launch."""
    with get_connection(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS habits (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                type TEXT NOT NULL CHECK (type IN ('build', 'quit')),
                emoji TEXT NOT NULL DEFAULT '⭐',
                color TEXT NOT NULL DEFAULT '#6366f1',
                frequency TEXT NOT NULL DEFAULT '{"mode":"daily","days":[0,1,2,3,4,5,6]}',
                start_date TEXT NOT NULL,
                created_at TEXT NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS entries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                habit_id INTEGER NOT NULL,
                date TEXT NOT NULL,
                state TEXT NOT NULL CHECK (state IN ('done', 'missed', 'relapse', 'skipped', 'cleared')),
                note TEXT NOT NULL DEFAULT '',
                UNIQUE (habit_id, date),
                FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
            );
            """
        )

        # Migrate existing habits table if it lacks sort_order
        habit_cols = {r["name"] for r in conn.execute("PRAGMA table_info(habits)").fetchall()}
        if "sort_order" not in habit_cols:
            conn.execute("ALTER TABLE habits ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;")
            conn.execute("UPDATE habits SET sort_order = id;")

        # Migrate existing entries table if it lacks the 'cleared' state in its CHECK constraint
        table_row = conn.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='entries'"
        ).fetchone()
        if table_row and "'cleared'" not in (table_row["sql"] or ""):
            conn.executescript(
                """
                PRAGMA foreign_keys = OFF;
                ALTER TABLE entries RENAME TO entries_old;
                CREATE TABLE entries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    habit_id INTEGER NOT NULL,
                    date TEXT NOT NULL,
                    state TEXT NOT NULL CHECK (state IN ('done', 'missed', 'relapse', 'skipped', 'cleared')),
                    note TEXT NOT NULL DEFAULT '',
                    UNIQUE (habit_id, date),
                    FOREIGN KEY (habit_id) REFERENCES habits(id) ON DELETE CASCADE
                );
                INSERT INTO entries (id, habit_id, date, state, note)
                SELECT id, habit_id, date, state, note FROM entries_old;
                DROP TABLE entries_old;
                PRAGMA foreign_keys = ON;
                """
            )


def _seed_sample_data(conn: sqlite3.Connection) -> None:
    """Insert 3 realistic sample habits (Build & Quit) with recent entries."""
    today = date.today()
    now_iso = datetime.now(timezone.utc).isoformat()
    start_str = (today - timedelta(days=20)).isoformat()

    samples: list[dict[str, Any]] = [
        {
            "name": "Morning Hydration",
            "description": "Drink 500ml of water right after waking up",
            "type": "build",
            "emoji": "💧",
            "color": "#0ea5e9",
            "frequency": {"mode": "daily", "days": [0, 1, 2, 3, 4, 5, 6]},
            "entries": [
                (-6, "done", ""),
                (-5, "done", ""),
                (-4, "done", ""),
                (-3, "skipped", "Traveling"),
                (-2, "done", ""),
                (-1, "done", ""),
                (0, "done", ""),
            ],
        },
        {
            "name": "Deep Reading",
            "description": "Read 20 pages of non-fiction or literature",
            "type": "build",
            "emoji": "📚",
            "color": "#8b5cf6",
            "frequency": {"mode": "weekdays", "days": [0, 1, 2, 3, 4]},
            "entries": [
                (-5, "done", ""),
                (-4, "done", ""),
                (-3, "missed", "Late work"),
                (-2, "done", ""),
                (-1, "done", ""),
            ],
        },
        {
            "name": "No Added Sugar",
            "description": "Avoid sweets, sodas, and desserts",
            "type": "quit",
            "emoji": "🍬",
            "color": "#10b981",
            "frequency": {"mode": "daily", "days": [0, 1, 2, 3, 4, 5, 6]},
            "entries": [
                (-9, "done", ""),
                (-8, "done", ""),
                (-7, "relapse", "Birthday cake at office"),
                (-6, "done", ""),
                (-5, "done", ""),
                (-4, "done", ""),
                (-3, "done", ""),
                (-2, "done", ""),
                (-1, "done", ""),
                (0, "done", ""),
            ],
        },
    ]

    for item in samples:
        cur = conn.execute(
            """
            INSERT INTO habits (name, description, type, emoji, color, frequency, start_date, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                item["name"],
                item["description"],
                item["type"],
                item["emoji"],
                item["color"],
                json.dumps(item["frequency"]),
                start_str,
                now_iso,
            ),
        )
        habit_id = cur.lastrowid
        for offset, state, note in item["entries"]:
            entry_date = (today + timedelta(days=offset)).isoformat()
            conn.execute(
                """
                INSERT INTO entries (habit_id, date, state, note)
                VALUES (?, ?, ?, ?)
                """,
                (habit_id, entry_date, state, note),
            )


def _row_to_habit(row: sqlite3.Row) -> dict[str, Any]:
    freq: dict[str, Any]
    try:
        freq = json.loads(row["frequency"])
    except json.JSONDecodeError:
        freq = {"mode": "daily", "days": [0, 1, 2, 3, 4, 5, 6]}
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "type": row["type"],
        "emoji": row["emoji"],
        "color": row["color"],
        "frequency": freq,
        "start_date": row["start_date"],
        "created_at": row["created_at"],
    }


def list_habits(db_path: Path = DB_PATH) -> list[dict[str, Any]]:
    """Return all habits ordered by sort_order then ID."""
    with get_connection(db_path) as conn:
        rows = conn.execute("SELECT * FROM habits ORDER BY sort_order ASC, id ASC").fetchall()
        return [_row_to_habit(r) for r in rows]


def reorder_habits(ordered_ids: list[int], db_path: Path = DB_PATH) -> None:
    """Persist custom display order for habits."""
    with get_connection(db_path) as conn:
        for idx, habit_id in enumerate(ordered_ids):
            conn.execute("UPDATE habits SET sort_order = ? WHERE id = ?", (idx, int(habit_id)))


def get_habit(habit_id: int, db_path: Path = DB_PATH) -> dict[str, Any] | None:
    """Return a single habit by ID or None."""
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM habits WHERE id = ?", (habit_id,)).fetchone()
        return _row_to_habit(row) if row else None


def create_habit(payload: dict[str, Any], db_path: Path = DB_PATH) -> dict[str, Any]:
    """Insert a new habit and return the created record."""
    name = str(payload.get("name", "")).strip()
    if not name:
        raise ValueError("Habit name is required.")

    habit_type = str(payload.get("type", "build")).lower()
    if habit_type not in VALID_HABIT_TYPES:
        raise ValueError(f"Invalid habit type: {habit_type}")

    description = str(payload.get("description", "")).strip()
    emoji = str(payload.get("emoji", "⭐")).strip() or "⭐"
    color = str(payload.get("color", "#6366f1")).strip() or "#6366f1"
    frequency = payload.get("frequency") or {"mode": "daily", "days": [0, 1, 2, 3, 4, 5, 6]}
    start_date = str(payload.get("start_date") or date.today().isoformat())
    created_at = datetime.now(timezone.utc).isoformat()

    with get_connection(db_path) as conn:
        max_row = conn.execute("SELECT COALESCE(MAX(sort_order), 0) AS mx FROM habits").fetchone()
        next_order = int(max_row["mx"]) + 1 if max_row else 1
        cur = conn.execute(
            """
            INSERT INTO habits (name, description, type, emoji, color, frequency, start_date, created_at, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (name, description, habit_type, emoji, color, json.dumps(frequency), start_date, created_at, next_order),
        )
        new_id = int(cur.lastrowid)
        row = conn.execute("SELECT * FROM habits WHERE id = ?", (new_id,)).fetchone()
        return _row_to_habit(row)


def update_habit(habit_id: int, payload: dict[str, Any], db_path: Path = DB_PATH) -> dict[str, Any] | None:
    """Update an existing habit and return it, or None if not found."""
    existing = get_habit(habit_id, db_path)
    if not existing:
        return None

    name = str(payload.get("name", existing["name"])).strip()
    if not name:
        raise ValueError("Habit name cannot be empty.")

    habit_type = str(payload.get("type", existing["type"])).lower()
    if habit_type not in VALID_HABIT_TYPES:
        raise ValueError(f"Invalid habit type: {habit_type}")

    description = str(payload.get("description", existing["description"])).strip()
    emoji = str(payload.get("emoji", existing["emoji"])).strip() or "⭐"
    color = str(payload.get("color", existing["color"])).strip() or "#6366f1"
    frequency = payload.get("frequency", existing["frequency"])
    start_date = str(payload.get("start_date", existing["start_date"]))

    with get_connection(db_path) as conn:
        conn.execute(
            """
            UPDATE habits
            SET name = ?, description = ?, type = ?, emoji = ?, color = ?, frequency = ?, start_date = ?
            WHERE id = ?
            """,
            (name, description, habit_type, emoji, color, json.dumps(frequency), start_date, habit_id),
        )
        row = conn.execute("SELECT * FROM habits WHERE id = ?", (habit_id,)).fetchone()
        return _row_to_habit(row)


def delete_habit(habit_id: int, db_path: Path = DB_PATH) -> bool:
    """Delete a habit and its entries. Returns True if a row was deleted."""
    with get_connection(db_path) as conn:
        cur = conn.execute("DELETE FROM habits WHERE id = ?", (habit_id,))
        return cur.rowcount > 0


def list_entries(habit_id: int, db_path: Path = DB_PATH) -> list[dict[str, Any]]:
    """Return all entries for a given habit ordered by date."""
    with get_connection(db_path) as conn:
        rows = conn.execute(
            "SELECT id, habit_id, date, state, note FROM entries WHERE habit_id = ? ORDER BY date ASC",
            (habit_id,),
        ).fetchall()
        return [dict(r) for r in rows]


def upsert_entry(
    habit_id: int,
    entry_date: str,
    state: str | None,
    note: str = "",
    db_path: Path = DB_PATH,
) -> dict[str, Any] | None:
    """Create, update, or clear (when state is None) an entry for a habit on a date."""
    with get_connection(db_path) as conn:
        if state is None or state == "":
            conn.execute(
                "DELETE FROM entries WHERE habit_id = ? AND date = ?",
                (habit_id, entry_date),
            )
            return None

        clean_state = state.lower()
        if clean_state not in VALID_ENTRY_STATES:
            raise ValueError(f"Invalid entry state: {state}")

        conn.execute(
            """
            INSERT INTO entries (habit_id, date, state, note)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(habit_id, date) DO UPDATE SET
                state = excluded.state,
                note = excluded.note
            """,
            (habit_id, entry_date, clean_state, note.strip()),
        )
        row = conn.execute(
            "SELECT id, habit_id, date, state, note FROM entries WHERE habit_id = ? AND date = ?",
            (habit_id, entry_date),
        ).fetchone()
        return dict(row)
