"""Core background worker for Scan2Print Windows Local Print Agent."""

import hashlib
import os
import platform
import threading
import time
import urllib.error
import urllib.request
import json
from dataclasses import asdict
from typing import Callable, Optional

from config import AGENT_VERSION, TEMP_DIR, get_machine_fingerprint, load_config, save_config
from local_store import LocalStore
from printer_adapter import list_printers, submit_pdf_to_printer


def _http_json(url: str, method: str = "GET", body: Optional[dict] = None, headers: Optional[dict] = None, timeout: int = 15) -> tuple[int, dict]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req_headers = {"Content-Type": "application/json", **(headers or {})}
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="ignore")
        try:
            parsed = json.loads(raw) if raw else {}
        except Exception:
            parsed = {"error": raw or str(err)}
        return err.code, parsed


def _download_file(url: str, dest_path: str, timeout: int = 30) -> None:
    req = urllib.request.Request(url, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp, open(dest_path, "wb") as fh:
        while True:
            chunk = resp.read(65536)
            if not chunk:
                break
            fh.write(chunk)


def _sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


class Scan2PrintAgentWorker:
    def __init__(self, on_state_change: Optional[Callable[[], None]] = None, on_log: Optional[Callable[[str], None]] = None):
        self.cfg = load_config()
        self.store = LocalStore()
        self.on_state_change = on_state_change
        self.on_log = on_log
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None

        self.connection_status = "disconnected"
        self.current_job: Optional[str] = None
        self.auto_print_enabled = True
        self.error_logs: list[str] = []
        self._backoff_sec = 3

    def log(self, msg: str, is_error: bool = False):
        ts = time.strftime("%H:%M:%S")
        line = f"[{ts}] {msg}"
        if is_error:
            self.error_logs = ([line] + self.error_logs)[:50]
        if self.on_log:
            self.on_log(line)

    def _notify(self):
        if self.on_state_change:
            self.on_state_change()

    def _auth_headers(self) -> dict:
        return {
            "x-agent-device-id": self.cfg.get("device_id", ""),
            "x-agent-token": self.cfg.get("device_token", ""),
        }

    def pair_with_code(self, server_url: str, pairing_code: str, device_name: str) -> tuple[bool, str]:
        server_url = server_url.rstrip("/")
        payload = {
            "pairingCode": pairing_code.strip().upper(),
            "deviceName": device_name.strip() or platform.node(),
            "machineFingerprint": get_machine_fingerprint(),
            "agentVersion": AGENT_VERSION,
            "osInfo": f"{platform.system()} {platform.release()}",
        }
        status, data = _http_json(f"{server_url}/api/agent/pair", method="POST", body=payload)
        if status != 200 or not data.get("deviceToken"):
            msg = data.get("error", f"Pairing failed ({status})")
            self.log(msg, is_error=True)
            return False, msg

        self.cfg["server_url"] = server_url
        self.cfg["shop_id"] = data["shopId"]
        self.cfg["shop_name"] = data.get("shopName", "Paired Shop")
        self.cfg["device_id"] = data["deviceId"]
        self.cfg["device_token"] = data["deviceToken"]
        save_config(self.cfg)
        self.connection_status = "connected"
        self.log(f"Paired successfully with {self.cfg['shop_name']}")
        self._notify()
        return True, "Paired successfully"

    def send_heartbeat(self) -> bool:
        if not self.cfg.get("device_id") or not self.cfg.get("device_token"):
            self.connection_status = "unpaired"
            return False

        printers = [asdict(p) for p in list_printers(include_virtual=True)]
        payload = {
            "printers": printers,
            "defaultPrinter": self.cfg.get("default_printer") or (printers[0]["name"] if printers else ""),
            "agentVersion": AGENT_VERSION,
        }
        url = f"{self.cfg['server_url'].rstrip('/')}/api/agent/heartbeat"
        status, data = _http_json(url, method="POST", body=payload, headers=self._auth_headers())
        if status == 200:
            self.connection_status = "connected"
            self.auto_print_enabled = bool(data.get("autoPrintEnabled", True))
            if data.get("shopName"):
                self.cfg["shop_name"] = data["shopName"]
                save_config(self.cfg)
            self._backoff_sec = int(self.cfg.get("poll_interval_sec", 3))
            self._notify()
            return True

        if status in (401, 403):
            self.connection_status = "revoked"
            self.log(f"Device unauthorized/revoked ({status}): {data.get('error', '')}", is_error=True)
        else:
            self.connection_status = "reconnecting"
            self.log(f"Heartbeat error ({status}): {data.get('error', '')}", is_error=True)
        self._notify()
        return False

    def poll_and_process_once(self) -> Optional[str]:
        if not self.cfg.get("device_id") or not self.cfg.get("device_token"):
            return None

        url = f"{self.cfg['server_url'].rstrip('/')}/api/agent/jobs/claim"
        status, data = _http_json(url, method="POST", body={}, headers=self._auth_headers())
        if status == 204 or (status == 200 and not data.get("job")):
            return None
        if status != 200:
            self.log(f"Job claim error ({status}): {data.get('error', '')}", is_error=True)
            return None

        job = data["job"]
        job_id = job["jobId"]
        order_id = job["orderId"]
        order_number = job.get("orderNumber", order_id)
        lease_token = job["leaseToken"]
        idempotency_key = job["idempotencyKey"]
        download_url = job["downloadUrl"]
        expected_checksum = job.get("checksumSha256", "")
        print_config = job.get("printConfig", {})
        target_printer = job.get("printerName") or self.cfg.get("default_printer") or "Scan2Print Virtual Simulator"

        # Duplicate-print guard in local persistent SQLite
        if self.store.has_already_printed(job_id, idempotency_key):
            self.log(f"Duplicate print prevented for {order_number} (already printed locally)")
            self._report_status(job_id, lease_token, "COMPLETED", note="Already printed locally (idempotent skip)")
            return order_number

        self.current_job = f"{order_number} -> {target_printer}"
        self._notify()
        self.store.record_job(job_id, order_id, order_number, idempotency_key, target_printer, "CLAIMED", checksum_sha256=expected_checksum)

        temp_pdf = str(TEMP_DIR / f"{job_id}.pdf")
        try:
            full_dl_url = download_url if download_url.startswith("http") else f"{self.cfg['server_url'].rstrip('/')}{download_url}"
            _download_file(full_dl_url, temp_pdf)

            actual_checksum = _sha256_file(temp_pdf)
            if expected_checksum and actual_checksum != expected_checksum:
                raise RuntimeError(f"Checksum mismatch: expected {expected_checksum[:12]}, got {actual_checksum[:12]}")

            ok, spooler_id, err = submit_pdf_to_printer(
                temp_pdf,
                target_printer,
                print_config,
                simulation_mode=bool(self.cfg.get("simulation_mode", True)),
            )
            if not ok:
                self.store.record_job(job_id, order_id, order_number, idempotency_key, target_printer, "FAILED", error_message=err)
                self._report_status(job_id, lease_token, "FAILED", error_message=err)
                self.log(f"Print failed for {order_number}: {err}", is_error=True)
                return order_number

            self.store.record_job(job_id, order_id, order_number, idempotency_key, target_printer, "PRINT_SUBMITTED", spooler_job_id=spooler_id)
            self._report_status(job_id, lease_token, "PRINT_SUBMITTED", spooler_job_id=spooler_id)

            # Confirm completion after spooler acceptance so documents auto-purge immediately
            self.store.record_job(job_id, order_id, order_number, idempotency_key, target_printer, "COMPLETED", spooler_job_id=spooler_id)
            self._report_status(
                job_id,
                lease_token,
                "COMPLETED",
                spooler_job_id=spooler_id,
                note="Simulated print completed" if self.cfg.get("simulation_mode", True) else "Submitted to Windows printer spooler",
            )

            self.log(f"Printed {order_number} on {target_printer} (spooler: {spooler_id})")
            return order_number
        except Exception as exc:
            err_msg = str(exc)
            self.store.record_job(job_id, order_id, order_number, idempotency_key, target_printer, "FAILED", error_message=err_msg)
            self._report_status(job_id, lease_token, "FAILED", error_message=err_msg)
            self.log(f"Job {order_number} error: {err_msg}", is_error=True)
            return order_number
        finally:
            # Always delete temporary customer document from local disk after processing
            if os.path.exists(temp_pdf):
                try:
                    os.remove(temp_pdf)
                except Exception:
                    pass
            self.current_job = None
            self._notify()

    def _report_status(self, job_id: str, lease_token: str, status: str, spooler_job_id: Optional[str] = None, error_message: Optional[str] = None, note: Optional[str] = None):
        url = f"{self.cfg['server_url'].rstrip('/')}/api/agent/jobs/{job_id}/status"
        body = {
            "leaseToken": lease_token,
            "status": status,
            "spoolerJobId": spooler_job_id,
            "errorMessage": error_message,
            "note": note,
        }
        _http_json(url, method="POST", body=body, headers=self._auth_headers())

    def _run_loop(self):
        self.log("Agent worker started")
        while not self._stop_event.is_set():
            try:
                ok = self.send_heartbeat()
                if ok and self.auto_print_enabled:
                    self.poll_and_process_once()
                    wait_s = int(self.cfg.get("poll_interval_sec", 3))
                else:
                    wait_s = self._backoff_sec
                    self._backoff_sec = min(self._backoff_sec * 2, 30)
            except Exception as exc:
                self.connection_status = "reconnecting"
                self.log(f"Network loop error: {exc}", is_error=True)
                wait_s = self._backoff_sec
                self._backoff_sec = min(self._backoff_sec * 2, 30)
            self._stop_event.wait(wait_s)

    def start(self):
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run_loop, daemon=True)
        self._thread.start()

    def stop(self):
        self._stop_event.set()
        if self._thread:
            self._thread.join(timeout=3)
