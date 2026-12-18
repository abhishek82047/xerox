import Link from "next/link";
import { ArrowRight, Laptop, Printer, QrCode, Shield, Store } from "lucide-react";
import { Card, Badge } from "@/components/ui";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white text-slate-900 dark:from-slate-950 dark:to-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white font-bold">
              S2P
            </div>
            <span className="text-lg font-bold tracking-tight">Scan2Print</span>
          </div>
          <div className="flex items-center gap-3 text-sm font-medium">
            <Link href="/shop/sharma-xerox" className="text-slate-600 hover:text-slate-900 dark:text-slate-300">
              Customer Demo
            </Link>
            <Link
              href="/login"
              className="rounded-xl bg-slate-900 px-4 py-2 text-white hover:bg-slate-800 dark:bg-blue-600"
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-14 space-y-12">
        <section className="text-center space-y-4 max-w-3xl mx-auto">
          <Badge variant="info">Multi-Tenant Smart QR Printing SaaS</Badge>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">
            Scan QR. Edit IDs & PDFs. Print Automatically.
          </h1>
          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400">
            Zero-app customer printing portal, Aadhaar/PAN/Passport smart document editor, Razorpay & cash checkout,
            Windows Local Print Agent, and automatic document deletion after printing.
          </p>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <Card className="p-6 space-y-3">
            <QrCode className="h-8 w-8 text-blue-600" />
            <h2 className="text-lg font-bold">1. Customer Printing Portal</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Scan a shop QR code, crop ID cards or upload PDFs/DOCX, configure print options, and pay via UPI or cash.
            </p>
            <div className="flex flex-col gap-1.5 pt-2 text-sm font-medium">
              <Link href="/shop/sharma-xerox" className="inline-flex items-center gap-1 text-blue-600 hover:underline">
                Open Sharma Digital Xerox <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/shop/campus-print-hub" className="inline-flex items-center gap-1 text-emerald-600 hover:underline">
                Open Campus Print Hub <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </Card>

          <Card className="p-6 space-y-3">
            <Store className="h-8 w-8 text-emerald-600" />
            <h2 className="text-lg font-bold">2. Shopkeeper Dashboard</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Manage live print queues, confirm cash orders, download A4 QR posters, pair Windows Print Agents, and track revenue.
            </p>
            <div className="pt-2">
              <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline">
                Go to Shopkeeper Dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </Card>

          <Card className="p-6 space-y-3">
            <Shield className="h-8 w-8 text-violet-600" />
            <h2 className="text-lg font-bold">3. Super Admin Control Plane</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Approve or suspend shops, manage subscription plans & entitlements, monitor print agents, and view audit logs.
            </p>
            <div className="pt-2">
              <Link href="/admin" className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:underline">
                Go to Super Admin <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </Card>
        </section>

        <Card className="p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Laptop className="h-8 w-8 text-slate-700 dark:text-slate-300" />
            <div>
              <h3 className="font-bold">Windows Local Print Agent</h3>
              <p className="text-xs text-slate-500">
                Python + PyWin32 + SumatraPDF desktop agent in <code>agent/</code> with atomic job claiming & auto-cleanup.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
            <Printer className="h-4 w-4" /> Auto-deletes customer documents from storage & DB on completion
          </div>
        </Card>
      </main>
    </div>
  );
}
