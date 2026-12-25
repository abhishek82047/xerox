"""Windows printer discovery, SumatraPDF CLI submission, and Virtual Printer simulator."""

import os
import shutil
import subprocess
import time
import uuid
from dataclasses import dataclass
from typing import Optional

try:
    import win32print  # type: ignore
    HAS_WIN32 = True
except ImportError:
    HAS_WIN32 = False


@dataclass
class PrinterInfo:
    name: str
    system_name: str
    is_default: bool
    is_online: bool
    supports_color: bool
    supports_duplex: bool
    supported_sizes: list[str]
    spooler_status: str


def find_sumatra_pdf() -> Optional[str]:
    local_app = os.environ.get("LOCALAPPDATA", "")
    user_profile = os.environ.get("USERPROFILE", "")
    candidates = [
        shutil.which("SumatraPDF.exe"),
        shutil.which("SumatraPDF"),
        os.path.join(local_app, "SumatraPDF", "SumatraPDF.exe") if local_app else None,
        os.path.join(user_profile, "AppData", "Local", "SumatraPDF", "SumatraPDF.exe") if user_profile else None,
        r"C:\Program Files\SumatraPDF\SumatraPDF.exe",
        r"C:\Program Files (x86)\SumatraPDF\SumatraPDF.exe",
    ]
    for c in candidates:
        if c and os.path.exists(c):
            return c
    return None


def list_printers(include_virtual: bool = True) -> list[PrinterInfo]:
    printers: list[PrinterInfo] = []

    if HAS_WIN32:
        try:
            default_name = win32print.GetDefaultPrinter()
        except Exception:
            default_name = ""

        flags = win32print.PRINTER_ENUM_LOCAL | win32print.PRINTER_ENUM_CONNECTIONS
        try:
            raw_printers = win32print.EnumPrinters(flags, None, 2)
            for p in raw_printers:
                pname = p.get("pPrinterName", "Unknown Printer")
                port = p.get("pPortName", "")
                status_bits = p.get("Status", 0)
                is_offline = bool(status_bits & 0x00000080)  # PRINTER_STATUS_OFFLINE
                supports_color = False
                supports_duplex = False
                try:
                    # DC_COLORDEVICE = 32, DC_DUPLEX = 7
                    supports_color = win32print.DeviceCapabilities(pname, port, 32) == 1
                    supports_duplex = win32print.DeviceCapabilities(pname, port, 7) == 1
                except Exception:
                    pass
                printers.append(
                    PrinterInfo(
                        name=pname,
                        system_name=pname,
                        is_default=(pname == default_name),
                        is_online=not is_offline,
                        supports_color=supports_color,
                        supports_duplex=supports_duplex,
                        supported_sizes=["A4", "A3", "A5", "Legal"],
                        spooler_status="offline" if is_offline else "ready",
                    )
                )
        except Exception:
            pass

    if include_virtual:
        printers.append(
            PrinterInfo(
                name="Scan2Print Virtual Simulator",
                system_name="SCAN2PRINT_VIRTUAL_SIM",
                is_default=(len(printers) == 0),
                is_online=True,
                supports_color=True,
                supports_duplex=True,
                supported_sizes=["A4", "A3", "A5", "Legal"],
                spooler_status="ready (simulated)",
            )
        )

    return printers


def submit_pdf_to_printer(
    pdf_path: str,
    printer_name: str,
    print_config: dict,
    simulation_mode: bool = False,
) -> tuple[bool, str, Optional[str]]:
    """
    Submits a PDF file to the target printer.
    Returns (success, spooler_job_id_or_msg, error_message).
    """
    if not os.path.exists(pdf_path):
        return False, "", "Downloaded PDF missing on disk"

    if simulation_mode or printer_name in ("Scan2Print Virtual Simulator", "SCAN2PRINT_VIRTUAL_SIM"):
        time.sleep(0.8)
        sim_id = f"SIM-{uuid.uuid4().hex[:8].upper()}"
        return True, sim_id, None

    sumatra = find_sumatra_pdf()
    if not sumatra:
        return (
            False,
            "",
            "SumatraPDF.exe not found. Install SumatraPDF or enable Simulation Mode for dev testing.",
        )

    settings_parts: list[str] = []
    copies = int(print_config.get("copies", 1) or 1)
    if copies > 1:
        settings_parts.append(f"{copies}x")

    color_mode = print_config.get("colorMode", "bw")
    settings_parts.append("monochrome" if color_mode == "bw" else "color")

    duplex_mode = print_config.get("duplexMode", "single")
    if duplex_mode == "double":
        settings_parts.append("duplex")
    else:
        settings_parts.append("simplex")

    paper_size = print_config.get("paperSize", "A4")
    settings_parts.append(f"paper={paper_size}")

    orientation = print_config.get("orientation", "portrait")
    settings_parts.append(orientation)

    page_range = print_config.get("pageRange", "").strip()
    if page_range and print_config.get("pageSelection") == "custom":
        settings_parts.append(page_range)

    cmd = [
        sumatra,
        "-print-to",
        printer_name,
        "-print-settings",
        ",".join(settings_parts),
        "-silent",
        pdf_path,
    ]

    try:
        creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=25, creationflags=creation_flags)
        if proc.returncode != 0:
            return False, "", proc.stderr.strip() or f"SumatraPDF exited with code {proc.returncode}"
        spool_id = f"WIN-{uuid.uuid4().hex[:8].upper()}"
        return True, spool_id, None
    except subprocess.TimeoutExpired:
        return False, "", "Printer submission timed out after 60s"
    except Exception as exc:
        return False, "", str(exc)
