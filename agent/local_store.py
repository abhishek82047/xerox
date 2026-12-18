"""Local persistent SQLite store for duplicate-print prevention and job history."""

import sqlite3
from datetime import datetime, timezone
from typing import Optional
from config import DB_PATH


class LocalStore:
    def __init__(self, db_path=DB_PATH):
        self.db_path = str(db_path)
        self._init_db()

    def _connect(self):
        return sqlite3.connect(self.db_path, check_same_thread=False)

    def _init_db(self):
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS job_history (
                    job_id TEXT PRIMARY KEY,
                    order_id TEXT NOT NULL,
                    order_number TEXT,
                    idempotency_key TEXT UNIQUE NOT NULL,
                    printer_name TEXT,
                    status TEXT NOT NULL,
                    spooler_job_id TEXT,
                    checksum_sha256 TEXT,
                    error_message TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def has_already_printed(self, job_id: str, idempotency_key: str) -> bool:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT status FROM job_history
                WHERE (job_id = ? OR idempotency_key = ?)
                  AND status IN ('PRINT_SUBMITTED', 'COMPLETED')
                """,
                (job_id, idempotency_key),
            ).fetchone()
            return row is not None

    def record_job(
        self,
        job_id: str,
        order_id: str,
        order_number: str,
        idempotency_key: str,
        printer_name: str,
        status: str,
        spooler_job_id: Optional[str] = None,
        checksum_sha256: Optional[str] = None,
        error_message: Optional[str] = None,
    ):
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO job_history (
                    job_id, order_id, order_number, idempotency_key,
                    printer_name, status, spooler_job_id, checksum_sha256,
                    error_message, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(job_id) DO UPDATE SET
                    status = excluded.status,
                    printer_name = excluded.printer_name,
                    spooler_job_id = COALESCE(excluded.spooler_job_id, job_history.spooler_job_id),
                    error_message = excluded.error_message,
                    updated_at = excluded.updated_at
                """,
                (
                    job_id,
                    order_id,
                    order_number,
                    idempotency_key,
                    printer_name,
                    status,
                    spooler_job_id,
                    checksum_sha256,
                    error_message,
                    now,
                    now,
                ),
            )
            conn.commit()

    def list_history(self, limit: int = 50) -> list[dict]:
        with self._connect() as conn:
            conn.row_factory = sqlite3.Row
            rows = conn.execute(
                "SELECT * FROM job_history ORDER BY updated_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]
