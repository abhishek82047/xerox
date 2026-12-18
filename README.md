# Scan2Print — Multi-Tenant Smart QR Printing & Xerox Automation SaaS

**Scan2Print** is a production-oriented, multi-tenant QR-based smart printing platform with:
1. **Customer Printing Portal** (`/shop/[shop-slug]`) — mobile-first, zero-signup, English & Hindi UI, camera/gallery/PDF/DOCX upload, Smart Document & ID Card Editor, live pricing, Razorpay/Cash checkout, and live order tracking.
2. **Shopkeeper Dashboard** (`/dashboard`) — live print queue, cash payment confirmation, document preview, retry/refund controls, A4 QR poster PDF generator, Windows Print Agent pairing/revocation, and shop settings.
3. **Super Admin Dashboard** (`/admin`) — platform KPIs, MRR, shop approval/suspension, subscription plan & entitlement management, device monitoring, and audit logs (with zero access to customer identity documents).
4. **Windows Local Print Agent** (`agent/`) — Python desktop + tray/headless app using `pywin32` + SumatraPDF CLI (with Virtual Simulator for dev), atomic job claiming, SHA-256 verification, local SQLite duplicate-print prevention, and automatic temp-file deletion.
5. **Automatic Document Purge** — uploaded files are deleted from **both** private storage and the `order_files` database table immediately upon `COMPLETED` status, plus a scheduled retention cleanup endpoint (`/api/cron/cleanup`) for expired pending/failed orders.

---

## Project Structure

```
xroex/
├── web/                        # Next.js 16 App Router + TypeScript + Tailwind CSS
│   ├── src/app/
│   │   ├── page.tsx            # Scan2Print hub
│   │   ├── login/page.tsx      # Shopkeeper & Super Admin sign-in
│   │   ├── shop/[slug]/        # Mobile-first Customer Printing Portal
│   │   ├── dashboard/          # Shopkeeper Dashboard & A4 QR Poster Generator
│   │   ├── admin/              # Super Admin Control Plane
│   │   └── api/                # REST APIs (orders, files, payments, agent, admin, cron, docx)
│   ├── src/components/         # SmartDocumentEditor (Aadhaar/PAN/Passport/Crop) & UI
│   └── src/lib/                # Backend store, security, pricing, i18n, auth
├── agent/                      # Python Windows Local Print Agent
│   ├── main.py                 # Entry point (Tkinter GUI or --headless / --once)
│   ├── agent_core.py           # Polling, pairing, checksum verification, auto-cleanup
│   ├── printer_adapter.py      # PyWin32 + SumatraPDF CLI + Virtual Simulator
│   ├── local_store.py          # SQLite persistent job history & duplicate-print guard
│   ├── Scan2PrintAgent.spec    # PyInstaller EXE build spec
│   └── installer.iss           # Inno Setup Windows installer script
├── supabase/migrations/        # PostgreSQL schema, RLS, atomic claim RPC, purge trigger
├── scripts/e2e_test.mjs        # End-to-end verification suite
└── .env.example                # Environment variable template
```

---

## Quick Start (Local Development)

1. **Install web dependencies & run:**
   ```bash
   cd web
   npm install
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).
   In `auto` mode without Supabase/Razorpay credentials, the app uses a local file-backed store (`web/.local-data/`) and a Razorpay Test-Mode Simulator so every workflow runs locally.

2. **Development-Only Demo Accounts** (see `/login`):
   - **Shopkeeper 1 (Sharma Digital Xerox):** `sharma@scan2print.dev` / `DemoShop123!` (`/shop/sharma-xerox`)
   - **Shopkeeper 2 (Campus Print Hub):** `campus@scan2print.dev` / `DemoShop123!` (`/shop/campus-print-hub`)
   - **Super Admin:** `admin@scan2print.dev` / `DemoAdmin123!` (`/admin`)

---

## Production Setup (Supabase + Razorpay)

### 1. Supabase Database & Storage
1. Create a Supabase project and run the SQL migrations in order in the Supabase SQL Editor:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_cleanup.sql`
   - `supabase/migrations/0003_storage_and_retention.sql`
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `SCAN2PRINT_DATA_MODE=supabase` in `web/.env.local`.

### 2. Razorpay Payment Integration (Multi-Shop Compliant)
1. Enable **Razorpay Route** (Linked Accounts) for multi-shop merchant settlement so funds settle to each shop's `razorpay_account_id` rather than commingling unrelated businesses in a single account.
2. Set `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in `web/.env.local`.
3. Configure Razorpay Webhook URL to `https://<your-domain>/api/payments/razorpay/webhook` for `payment.captured`.

### 3. Windows Local Print Agent (Desktop & Installer)
1. Install Python 3.11+ dependencies:
   ```bash
   cd agent
   pip install -r requirements.txt
   ```
2. Run the desktop app:
   ```bash
   python main.py
   ```
3. To build a standalone Windows `.exe` and Inno Setup installer:
   ```bash
   pyinstaller Scan2PrintAgent.spec
   iscc installer.iss
   ```
   *(Requires `pyinstaller`, `SumatraPDF.exe`, and Inno Setup `iscc.exe` installed on the Windows build machine.)*

---

## Test Report (Verified in This Environment)

| Test Area | Mode | Result |
|---|---|---|
| Next.js Production Build (`npm run build`) | Local | **Passed** (0 TypeScript/route errors) |
| QR Shop Routing & Portal (`/shop/sharma-xerox`) | Local | **Passed** |
| File Magic-Byte & Security Validation | Local | **Passed** |
| Server-Side Pricing & Signed Preview URLs | Local | **Passed** |
| Razorpay Test-Mode Order & Signature Verify | Simulated Test Mode | **Passed** |
| Webhook HMAC Verification & Replay Guard | Simulated Webhook | **Passed** |
| Multi-Shop Tenant Isolation & Admin File Restriction | Local | **Passed** |
| Agent Pairing, Atomic Claim & Duplicate Guard | Simulated Printer | **Passed** |
| Auto-Purge from Storage & DB on `COMPLETED` | Local | **Passed** (404 on file URL + 0 `orderFiles` rows) |
| Super Admin Suspension & Entitlement Gate | Local | **Passed** |
| Python Print Agent (`python agent/main.py --once`) | Simulated Printer | **Passed** |

> **Hardware / External Service Note:** Physical Windows printer spooler output via `SumatraPDF.exe`, live Razorpay API calls, live Supabase cloud connections, and PyInstaller/Inno Setup EXE packaging were not executed because external API credentials, `SumatraPDF.exe`, `pyinstaller`, `iscc`, and physical printer hardware are not present in this environment.
