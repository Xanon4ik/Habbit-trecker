# HabitTracker

A fully offline personal habit-tracking application built with **Python 3.11+** and **SQLite**, served locally with a responsive dark-mode-first web interface.

## Tech Stack Choice
- **Backend:** Python 3.11+ standard library (`http.server`, `sqlite3`, `json`, `pathlib`) — zero external `pip` dependencies, instant offline startup.
- **Storage:** Local SQLite database (`data/habit_tracker.db`) with `habits` and `entries` tables.
- **Frontend:** Vanilla HTML/CSS/JS with `ResizeObserver` so the monthly calendar automatically switches between **square cells** (compact/side view) and **wider rectangular cells** (expanded/wide view).

## Project Structure

```text
Habbit-trecker/
├── habit_tracker/
│   ├── __init__.py
│   ├── config.py        # Paths, server defaults, valid states/types
│   ├── db.py            # SQLite schema, first-launch seed data, CRUD
│   ├── analytics.py     # Streak & rate calculations (Build vs. Quit)
│   └── server.py        # Local HTTP server & JSON REST API
├── static/
│   ├── index.html       # Main app shell (Dark mode default)
│   ├── styles.css       # Responsive layout & square/rectangle calendar cells
│   └── app.js           # Interactive dashboard, calendar, modals, shortcuts
├── run.py               # Launcher script
├── requirements.txt     # Standard-library only (no external packages)
└── README.md
```

## Features
- **Build / Maintain** habits: tracks current streak, longest streak, total completed days, and completion rate (%).
- **Quit / Abstain** habits: tracks days since last relapse, longest clean streak, total clean days, and relapse log with notes.
- **Custom Emoji & Color**: assign any emoji and any hex color per habit.
- **Responsive Calendar**: click any day to mark **Done / Missed / Skipped / Relapse** with an optional note; drag the calendar corner or click **Expand** to switch between **Square** and **Rectangle** day cells.
- **Keyboard Shortcuts**:
  - `Ctrl + N`: New Habit
  - `T`: Jump calendar to Today
  - `Esc`: Close open modal

## Setup & Run

1. Ensure **Python 3.11+** is installed (`python --version`).
2. Start the application:

```bash
python run.py
```

3. Your browser will open automatically at `http://127.0.0.1:8765`.
   - Optional flags: `python run.py --port 9000 --no-browser`
   - The app starts with an empty habit list. Select the centered **Create new habbit** prompt or its **+** button to add your first habit.
