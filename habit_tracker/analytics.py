"""Progress and streak analytics for Build and Quit habits."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any


def _parse_date(value: str) -> date:
    return date.fromisoformat(value)


def compute_habit_stats(
    habit: dict[str, Any],
    entries: list[dict[str, Any]],
    today: date | None = None,
) -> dict[str, Any]:
    """Compute streaks, completion rates, and today's status for a habit."""
    ref_today = today or date.today()
    today_str = ref_today.isoformat()
    entry_map: dict[str, dict[str, Any]] = {e["date"]: e for e in entries}
    today_entry = entry_map.get(today_str)
    today_state: str | None = today_entry["state"] if today_entry else None

    start_dt = _parse_date(habit["start_date"])
    if start_dt > ref_today:
        start_dt = ref_today
    earliest_entry = min((_parse_date(k) for k in entry_map), default=start_dt)
    effective_start = min(start_dt, earliest_entry)

    if habit["type"] == "quit":
        return _compute_quit_stats(effective_start, ref_today, entry_map, today_state)
    return _compute_build_stats(habit, effective_start, ref_today, entry_map, today_state)


def _compute_done_streaks(
    start_dt: date,
    ref_today: date,
    scheduled_weekdays: set[int],
    entry_map: dict[str, dict[str, Any]],
    today_state: str | None,
) -> tuple[int, int]:
    """Compute (current_streak, longest_streak) from 'done' entries."""
    current_streak = 0
    if today_state == "done":
        cursor: date | None = ref_today
    elif today_state in (None, "skipped"):
        cursor = ref_today - timedelta(days=1)
    else:
        cursor = None

    while cursor is not None and cursor >= start_dt:
        st = entry_map.get(cursor.isoformat(), {}).get("state")
        if st == "done":
            current_streak += 1
            cursor -= timedelta(days=1)
        elif st == "skipped" or (cursor.weekday() not in scheduled_weekdays and st is None):
            cursor -= timedelta(days=1)
        else:
            break

    longest_streak = 0
    running = 0
    scan = start_dt
    while scan <= ref_today:
        st = entry_map.get(scan.isoformat(), {}).get("state")
        if st == "done":
            running += 1
            if running > longest_streak:
                longest_streak = running
        elif st == "skipped" or (scan.weekday() not in scheduled_weekdays and st is None):
            pass
        else:
            running = 0
        scan += timedelta(days=1)

    return current_streak, max(longest_streak, current_streak)


def _compute_build_stats(
    habit: dict[str, Any],
    start_dt: date,
    ref_today: date,
    entry_map: dict[str, dict[str, Any]],
    today_state: str | None,
) -> dict[str, Any]:
    freq = habit.get("frequency") or {}
    scheduled_weekdays: set[int] = set(freq.get("days", [0, 1, 2, 3, 4, 5, 6]))

    total_done = sum(1 for e in entry_map.values() if e["state"] == "done")
    current_streak, longest_streak = _compute_done_streaks(
        start_dt, ref_today, scheduled_weekdays, entry_map, today_state
    )

    # Completion rate overall & this month
    month_start = ref_today.replace(day=1)
    overall_rate = _calc_window_rate(start_dt, ref_today, scheduled_weekdays, entry_map)
    month_rate = _calc_window_rate(max(start_dt, month_start), ref_today, scheduled_weekdays, entry_map)

    return {
        "type": "build",
        "today_state": today_state,
        "current_streak": current_streak,
        "longest_streak": max(longest_streak, current_streak),
        "total_completed": total_done,
        "completion_rate": overall_rate,
        "month_rate": month_rate,
        "summary_badge": f"🔥 {current_streak}d",
        "summary_sub": f"✅ {month_rate}% this month",
    }


def _calc_window_rate(
    win_start: date,
    win_end: date,
    scheduled_weekdays: set[int],
    entry_map: dict[str, dict[str, Any]],
) -> int:
    scheduled = 0
    done = 0
    cur = win_start
    while cur <= win_end:
        st = entry_map.get(cur.isoformat(), {}).get("state")
        if cur.weekday() in scheduled_weekdays and st != "skipped":
            scheduled += 1
            if st == "done":
                done += 1
        cur += timedelta(days=1)
    if scheduled == 0:
        return 0
    return round((done / scheduled) * 100)


def _compute_quit_stats(
    start_dt: date,
    ref_today: date,
    entry_map: dict[str, dict[str, Any]],
    today_state: str | None,
) -> dict[str, Any]:
    # For Quit/Abstain habits, any day in [start_dt, ref_today] without an explicit entry is auto-clean ("done").
    effective_map: dict[str, dict[str, Any]] = dict(entry_map)
    scan = start_dt
    while scan <= ref_today:
        k = scan.isoformat()
        if k not in effective_map:
            effective_map[k] = {"date": k, "state": "done", "note": ""}
        scan += timedelta(days=1)

    effective_today_state = effective_map.get(ref_today.isoformat(), {}).get("state", today_state)
    relapse_entries = sorted(
        (e for e in effective_map.values() if e["state"] == "relapse" and _parse_date(e["date"]) <= ref_today),
        key=lambda e: e["date"],
    )
    all_days = {0, 1, 2, 3, 4, 5, 6}
    current_streak, longest_streak = _compute_done_streaks(
        start_dt, ref_today, all_days, effective_map, effective_today_state
    )
    clean_days = sum(
        1 for k, e in effective_map.items() if e["state"] == "done" and _parse_date(k) <= ref_today
    )
    total_days = max(1, (ref_today - start_dt).days + 1)
    clean_rate = round((clean_days / total_days) * 100)

    return {
        "type": "quit",
        "today_state": effective_today_state,
        "current_streak": current_streak,
        "longest_streak": longest_streak,
        "total_clean_days": clean_days,
        "relapse_count": len(relapse_entries),
        "relapses": [{"date": e["date"], "note": e["note"]} for e in reversed(relapse_entries)],
        "completion_rate": clean_rate,
        "summary_badge": f"🛡️ {current_streak}d clean",
        "summary_sub": f"{len(relapse_entries)} relapses",
    }
