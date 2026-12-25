"""Tkinter desktop UI, Windows startup toggle, and optional system tray for Scan2Print Agent."""

import os
import sys
import threading
import tkinter as tk
from tkinter import ttk, messagebox

from agent_core import Scan2PrintAgentWorker
from config import TEMP_DIR, save_config
from printer_adapter import list_printers, submit_pdf_to_printer

try:
    import winreg  # type: ignore
    HAS_WINREG = True
except ImportError:
    HAS_WINREG = False


def set_windows_startup(enable: bool) -> tuple[bool, str]:
    if not HAS_WINREG:
        return False, "Windows Registry not available"
    run_key = r"Software\Microsoft\Windows\CurrentVersion\Run"
    app_cmd = f'"{sys.executable}" "{os.path.abspath(__file__)}"'
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, run_key, 0, winreg.KEY_SET_VALUE) as key:
            if enable:
                winreg.SetValueEx(key, "Scan2PrintAgent", 0, winreg.REG_SZ, app_cmd)
            else:
                try:
                    winreg.DeleteValue(key, "Scan2PrintAgent")
                except FileNotFoundError:
                    pass
        return True, "Updated Windows startup setting"
    except Exception as exc:
        return False, str(exc)


class Scan2PrintDesktopApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("Scan2Print — Windows Local Print Agent")
        self.root.geometry("760x580")
        self.root.minsize(680, 520)

        self.worker = Scan2PrintAgentWorker(
            on_state_change=lambda: self.root.after(0, self.refresh_ui),
            on_log=lambda msg: self.root.after(0, lambda: self.append_log(msg)),
        )

        self._build_ui()
        self.refresh_printers()
        self.refresh_ui()
        self.worker.start()

    def _build_ui(self):
        pad = {"padx": 10, "pady": 6}
        top = ttk.LabelFrame(self.root, text="Shop & Connection Status")
        top.pack(fill="x", **pad)

        self.lbl_shop = ttk.Label(top, text="Shop: Not Paired", font=("Segoe UI", 11, "bold"))
        self.lbl_shop.grid(row=0, column=0, sticky="w", padx=8, pady=4)

        self.lbl_status = ttk.Label(top, text="Status: disconnected")
        self.lbl_status.grid(row=0, column=1, sticky="w", padx=16, pady=4)

        self.lbl_autoprint = ttk.Label(top, text="Auto-Print: ON")
        self.lbl_autoprint.grid(row=0, column=2, sticky="w", padx=16, pady=4)

        self.lbl_current = ttk.Label(top, text="Current Job: Idle")
        self.lbl_current.grid(row=1, column=0, columnspan=3, sticky="w", padx=8, pady=2)

        # Pairing frame
        pair = ttk.LabelFrame(self.root, text="Pair with Shop")
        pair.pack(fill="x", **pad)

        ttk.Label(pair, text="Server URL:").grid(row=0, column=0, padx=6, pady=4, sticky="w")
        self.ent_server = ttk.Entry(pair, width=30)
        self.ent_server.insert(0, self.worker.cfg.get("server_url", "http://localhost:3000"))
        self.ent_server.grid(row=0, column=1, padx=4, pady=4)

        ttk.Label(pair, text="Pairing Code:").grid(row=0, column=2, padx=6, pady=4, sticky="w")
        self.ent_code = ttk.Entry(pair, width=14)
        self.ent_code.grid(row=0, column=3, padx=4, pady=4)

        ttk.Button(pair, text="Pair Device", command=self.on_pair).grid(row=0, column=4, padx=8, pady=4)

        # Printer configuration
        prn = ttk.LabelFrame(self.root, text="Printers & Settings")
        prn.pack(fill="x", **pad)

        ttk.Label(prn, text="Default Printer:").grid(row=0, column=0, padx=6, pady=4, sticky="w")
        self.cmb_printer = ttk.Combobox(prn, state="readonly", width=42)
        self.cmb_printer.grid(row=0, column=1, padx=4, pady=4)
        self.cmb_printer.bind("<<ComboboxSelected>>", self.on_printer_selected)

        ttk.Button(prn, text="Refresh", command=self.refresh_printers).grid(row=0, column=2, padx=4, pady=4)
        ttk.Button(prn, text="Test Print", command=self.on_test_print).grid(row=0, column=3, padx=4, pady=4)

        self.var_sim = tk.BooleanVar(value=bool(self.worker.cfg.get("simulation_mode", True)))
        ttk.Checkbutton(prn, text="Virtual Simulation Mode (Dev)", variable=self.var_sim, command=self.on_toggle_sim).grid(row=1, column=0, columnspan=2, sticky="w", padx=6, pady=2)

        self.var_startup = tk.BooleanVar(value=bool(self.worker.cfg.get("auto_start", False)))
        ttk.Checkbutton(prn, text="Start with Windows", variable=self.var_startup, command=self.on_toggle_startup).grid(row=1, column=2, columnspan=2, sticky="w", padx=6, pady=2)

        # Notebook for History & Logs
        nb = ttk.Notebook(self.root)
        nb.pack(fill="both", expand=True, **pad)

        hist_frame = ttk.Frame(nb)
        nb.add(hist_frame, text="Print History")
        self.tree = ttk.Treeview(hist_frame, columns=("order", "printer", "status", "spooler", "updated"), show="headings")
        for col, title, w in [("order", "Order #", 120), ("printer", "Printer", 200), ("status", "Status", 120), ("spooler", "Spooler ID", 110), ("updated", "Updated", 160)]:
            self.tree.heading(col, text=title)
            self.tree.column(col, width=w)
        self.tree.pack(fill="both", expand=True)

        log_frame = ttk.Frame(nb)
        nb.add(log_frame, text="Activity & Error Logs")
        self.txt_logs = tk.Text(log_frame, height=12, state="disabled", wrap="word")
        self.txt_logs.pack(fill="both", expand=True)

    def refresh_printers(self):
        printers = list_printers(include_virtual=True)
        names = [p.name for p in printers]
        self.cmb_printer["values"] = names
        current = self.worker.cfg.get("default_printer")
        if current in names:
            self.cmb_printer.set(current)
        elif names:
            self.cmb_printer.set(names[0])
            self.worker.cfg["default_printer"] = names[0]
            save_config(self.worker.cfg)

    def refresh_ui(self):
        self.lbl_shop.config(text=f"Shop: {self.worker.cfg.get('shop_name', 'Not Paired')}")
        self.lbl_status.config(text=f"Status: {self.worker.connection_status}")
        self.lbl_autoprint.config(text=f"Auto-Print: {'ON' if self.worker.auto_print_enabled else 'OFF'}")
        self.lbl_current.config(text=f"Current Job: {self.worker.current_job or 'Idle'}")

        for item in self.tree.get_children():
            self.tree.delete(item)
        for row in self.worker.store.list_history(30):
            self.tree.insert("", "end", values=(
                row.get("order_number", ""),
                row.get("printer_name", ""),
                row.get("status", ""),
                row.get("spooler_job_id", "") or "-",
                row.get("updated_at", "")[:19],
            ))

    def append_log(self, msg: str):
        self.txt_logs.config(state="normal")
        self.txt_logs.insert("1.0", msg + "\n")
        self.txt_logs.config(state="disabled")

    def on_pair(self):
        ok, msg = self.worker.pair_with_code(self.ent_server.get(), self.ent_code.get(), os.environ.get("COMPUTERNAME", "Shop-PC"))
        if ok:
            messagebox.showinfo("Scan2Print", msg)
        else:
            messagebox.showerror("Pairing Error", msg)
        self.refresh_ui()

    def on_printer_selected(self, _evt=None):
        self.worker.cfg["default_printer"] = self.cmb_printer.get()
        save_config(self.worker.cfg)

    def on_toggle_sim(self):
        self.worker.cfg["simulation_mode"] = bool(self.var_sim.get())
        save_config(self.worker.cfg)

    def on_toggle_startup(self):
        enable = bool(self.var_startup.get())
        ok, msg = set_windows_startup(enable)
        if not ok:
            messagebox.showwarning("Startup Setting", msg)
        self.worker.cfg["auto_start"] = enable
        save_config(self.worker.cfg)

    def on_test_print(self):
        printer_name = self.cmb_printer.get()
        sim_mode = bool(self.var_sim.get())
        self.worker.log(f"Sending test print to {printer_name}...")

        def _run():
            test_pdf = str(TEMP_DIR / "scan2print_test_page.pdf")
            minimal_pdf = (
                b"%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n"
                b"2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n"
                b"3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>endobj\n"
                b"xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n"
                b"trailer<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n"
            )
            with open(test_pdf, "wb") as fh:
                fh.write(minimal_pdf)
            try:
                ok, spool_id, err = submit_pdf_to_printer(
                    test_pdf,
                    printer_name,
                    {"copies": 1, "colorMode": "bw", "duplexMode": "single", "paperSize": "A4"},
                    simulation_mode=sim_mode,
                )
                if ok:
                    self.worker.log(f"Test print sent! Spooler ID: {spool_id}")
                    self.root.after(0, lambda: messagebox.showinfo("Test Print", f"Test print submitted! Spooler ID: {spool_id}"))
                else:
                    self.worker.log(f"Test print failed: {err}", is_error=True)
                    self.root.after(0, lambda: messagebox.showerror("Test Print Failed", err or "Unknown error"))
            finally:
                if os.path.exists(test_pdf):
                    try:
                        os.remove(test_pdf)
                    except Exception:
                        pass

        threading.Thread(target=_run, daemon=True).start()

    def on_close(self):
        self.worker.stop()
        self.root.destroy()
