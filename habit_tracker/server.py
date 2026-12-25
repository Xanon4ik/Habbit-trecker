"""Local HTTP server and REST API for HabitTracker."""

from __future__ import annotations

import json
import hashlib
import hmac
import mimetypes
import os
import socket
import time
from http.cookies import SimpleCookie
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from .analytics import compute_habit_stats
from .config import DB_PATH, DEFAULT_HOST, DEFAULT_PORT, STATIC_DIR
from .db import (
    create_habit,
    delete_habit,
    get_habit,
    init_db,
    list_entries,
    list_habits,
    reorder_habits,
    update_habit,
    upsert_entry,
)


class HabitRequestHandler(BaseHTTPRequestHandler):
    """Serve static frontend assets and local JSON API endpoints."""

    db_path: Path = DB_PATH
    static_dir: Path = STATIC_DIR
    session_cookie = "habit_session"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        """Suppress noisy default stderr logging for cleaner console output."""
        return

    def _send_json(self, status: int, payload: Any, headers: dict[str, str] | None = None) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw else {}

    def _app_password(self) -> str:
        return os.environ.get("HABIT_APP_PASSWORD", "")

    def _session_value(self, expires: int) -> str:
        password = self._app_password().encode("utf-8")
        signature = hmac.new(password, str(expires).encode("ascii"), hashlib.sha256).hexdigest()
        return f"{expires}.{signature}"

    def _has_valid_session(self) -> bool:
        password = self._app_password()
        if not password:
            return True
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie", ""))
            value = cookie[self.session_cookie].value
            expiry_text, signature = value.split(".", 1)
            expiry = int(expiry_text)
        except (KeyError, ValueError):
            return False
        return expiry > int(time.time()) and hmac.compare_digest(signature, self._session_value(expiry).split(".", 1)[1])

    def _require_session(self) -> bool:
        if self._has_valid_session():
            return True
        self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "Enter your app password to continue."})
        return False

    def _serve_static(self, rel_path: str) -> None:
        clean_rel = "index.html" if rel_path in ("", "/") else rel_path.lstrip("/")
        target = (self.static_dir / clean_rel).resolve()
        if not str(target).startswith(str(self.static_dir.resolve())) or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return

        mime_type, _ = mimetypes.guess_type(str(target))
        content = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{mime_type or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/") and not self._require_session():
            return

        if path == "/api/network":
            lan_ip = _get_lan_ip()
            port = self.server.server_port
            self._send_json(
                HTTPStatus.OK,
                {
                    "lan_ip": lan_ip,
                    "port": port,
                    "lan_url": f"http://{lan_ip}:{port}",
                },
            )
            return

        if path == "/api/habits":
            habits = list_habits(self.db_path)
            enriched = []
            for h in habits:
                entries = list_entries(h["id"], self.db_path)
                enriched.append(
                    {
                        **h,
                        "entries": entries,
                        "stats": compute_habit_stats(h, entries),
                    }
                )
            self._send_json(HTTPStatus.OK, {"habits": enriched})
            return

        if path.startswith("/api/habits/"):
            parts = [p for p in path.split("/") if p]
            if len(parts) == 3 and parts[2].isdigit():
                habit_id = int(parts[2])
                habit = get_habit(habit_id, self.db_path)
                if not habit:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Habit not found"})
                    return
                entries = list_entries(habit_id, self.db_path)
                self._send_json(
                    HTTPStatus.OK,
                    {
                        "habit": {
                            **habit,
                            "entries": entries,
                            "stats": compute_habit_stats(habit, entries),
                        }
                    },
                )
                return

        self._serve_static(path)

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        try:
            body = self._read_json()
        except json.JSONDecodeError:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON body"})
            return

        if path == "/api/login":
            configured_password = self._app_password()
            provided_password = str(body.get("password", ""))
            if not configured_password or not hmac.compare_digest(provided_password, configured_password):
                self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "Incorrect app password."})
                return
            expires = int(time.time()) + 30 * 24 * 60 * 60
            secure = "; Secure" if self.headers.get("X-Forwarded-Proto", "").lower() == "https" else ""
            self._send_json(
                HTTPStatus.OK,
                {"ok": True},
                {"Set-Cookie": f"{self.session_cookie}={self._session_value(expires)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000{secure}"},
            )
            return

        if path.startswith("/api/") and not self._require_session():
            return

        if path == "/api/network":
            lan_ip = _get_lan_ip()
            port = self.server.server_port
            self._send_json(
                HTTPStatus.OK,
                {
                    "lan_ip": lan_ip,
                    "port": port,
                    "lan_url": f"http://{lan_ip}:{port}",
                },
            )
            return

        if path == "/api/habits/reorder":
            ids = body.get("ids")
            if not isinstance(ids, list):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "ids must be a list"})
                return
            reorder_habits([int(x) for x in ids], self.db_path)
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/habits":
            try:
                created = create_habit(body, self.db_path)
                entries = list_entries(created["id"], self.db_path)
                self._send_json(
                    HTTPStatus.CREATED,
                    {
                        "habit": {
                            **created,
                            "entries": entries,
                            "stats": compute_habit_stats(created, entries),
                        }
                    },
                )
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        if path.startswith("/api/habits/") and path.endswith("/entries"):
            parts = [p for p in path.split("/") if p]
            if len(parts) == 4 and parts[2].isdigit():
                habit_id = int(parts[2])
                habit = get_habit(habit_id, self.db_path)
                if not habit:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Habit not found"})
                    return
                entry_date = str(body.get("date", "")).strip()
                if not entry_date:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Date is required"})
                    return
                try:
                    raw_state = body.get("state")
                    if habit["type"] == "quit" and (raw_state is None or raw_state == ""):
                        raw_state = "cleared"
                    entry = upsert_entry(
                        habit_id=habit_id,
                        entry_date=entry_date,
                        state=raw_state,
                        note=str(body.get("note", "")),
                        db_path=self.db_path,
                    )
                    entries = list_entries(habit_id, self.db_path)
                    self._send_json(
                        HTTPStatus.OK,
                        {
                            "entry": entry,
                            "entries": entries,
                            "stats": compute_habit_stats(habit, entries),
                        },
                    )
                except ValueError as exc:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
                return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})

    def do_PUT(self) -> None:
        path = urlparse(self.path).path
        parts = [p for p in path.split("/") if p]
        if len(parts) == 3 and parts[0] == "api" and parts[1] == "habits" and parts[2].isdigit():
            habit_id = int(parts[2])
            try:
                body = self._read_json()
                updated = update_habit(habit_id, body, self.db_path)
                if not updated:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Habit not found"})
                    return
                entries = list_entries(habit_id, self.db_path)
                self._send_json(
                    HTTPStatus.OK,
                    {
                        "habit": {
                            **updated,
                            "entries": entries,
                            "stats": compute_habit_stats(updated, entries),
                        }
                    },
                )
            except (json.JSONDecodeError, ValueError) as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})

    def do_DELETE(self) -> None:
        path = urlparse(self.path).path
        parts = [p for p in path.split("/") if p]
        if len(parts) == 3 and parts[0] == "api" and parts[1] == "habits" and parts[2].isdigit():
            habit_id = int(parts[2])
            if delete_habit(habit_id, self.db_path):
                self._send_json(HTTPStatus.OK, {"deleted": True})
            else:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Habit not found"})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})


def _get_lan_ip() -> str:
    """Detect the local LAN IPv4 address for phone access."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def run_server(host: str = DEFAULT_HOST, port: int = DEFAULT_PORT, db_path: Path = DB_PATH) -> ThreadingHTTPServer:
    """Initialize SQLite and create a configured ThreadingHTTPServer."""
    if os.environ.get("RENDER") and len(os.environ.get("HABIT_APP_PASSWORD", "")) < 12:
        raise RuntimeError("Set HABIT_APP_PASSWORD to at least 12 characters before deploying the public service.")
    init_db(db_path)

    class ConfiguredHandler(HabitRequestHandler):
        pass

    ConfiguredHandler.db_path = db_path
    ConfiguredHandler.static_dir = STATIC_DIR
    return ThreadingHTTPServer((host, port), ConfiguredHandler)
