"""Launch script for HabitTracker."""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import threading
import webbrowser
from pathlib import Path

from habit_tracker.config import DEFAULT_HOST, DEFAULT_PORT
from habit_tracker.server import run_server


def _open_as_app_window(url: str) -> None:
    """Open HabitTracker in a standalone desktop app window (no browser tabs/address bar)."""
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        shutil.which("msedge"),
        shutil.which("chrome"),
    ]
    for exe in candidates:
        if exe and Path(exe).is_file():
            subprocess.Popen(
                [exe, f"--app={url}", "--window-size=1280,840"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "DETACHED_PROCESS", 0),
            )
            return
    webbrowser.open(url)


def main() -> None:
    """Start the local HabitTracker server and open it as a desktop app window."""
    parser = argparse.ArgumentParser(description="Run HabitTracker locally.")
    parser.add_argument("--host", default=DEFAULT_HOST, help="Host to bind (default: 0.0.0.0)")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Port to listen on (default: 8765)")
    parser.add_argument("--no-browser", action="store_true", help="Do not open app window automatically")
    args = parser.parse_args()

    local_host = "127.0.0.1" if args.host == "0.0.0.0" else args.host
    url = f"http://{local_host}:{args.port}"
    try:
        server = run_server(host=args.host, port=args.port)
    except OSError:
        # Server already running: just open the desktop app window
        if not args.no_browser:
            _open_as_app_window(url)
        return

    print(f"HabitTracker running at {url} (Press Ctrl+C to stop)")

    if not args.no_browser:
        threading.Timer(0.4, lambda: _open_as_app_window(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down HabitTracker...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
