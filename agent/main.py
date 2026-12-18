"""Entry point for Scan2Print Windows Local Print Agent (GUI or --headless)."""

import argparse
import time

from agent_core import Scan2PrintAgentWorker


def main():
    parser = argparse.ArgumentParser(description="Scan2Print Windows Local Print Agent")
    parser.add_argument("--headless", action="store_true", help="Run without Tkinter GUI")
    parser.add_argument("--pair", type=str, help="Pair using pairing code before starting")
    parser.add_argument("--server", type=str, default="http://localhost:3000", help="Scan2Print backend URL")
    parser.add_argument("--once", action="store_true", help="Run one heartbeat + poll cycle and exit")
    args = parser.parse_args()

    if args.headless or args.once or args.pair:
        worker = Scan2PrintAgentWorker(on_log=print)
        if args.pair:
            ok, msg = worker.pair_with_code(args.server, args.pair, "Headless-Agent")
            print(f"Pair result: {ok} - {msg}")
            if not ok:
                raise SystemExit(1)
        if args.once:
            worker.send_heartbeat()
            worker.poll_and_process_once()
            return
        worker.start()
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            worker.stop()
    else:
        import tkinter as tk
        from gui import Scan2PrintDesktopApp

        root = tk.Tk()
        app = Scan2PrintDesktopApp(root)
        root.protocol("WM_DELETE_WINDOW", app.on_close)
        root.mainloop()


if __name__ == "__main__":
    main()
