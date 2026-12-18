import Link from "next/link";
import {
  ArrowRight,
  Check,
  CreditCard,
  Laptop,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Wand2,
} from "lucide-react";
import { Badge, Card } from "@/components/ui";

const PLANS = [
  {
    name: "Free Trial",
    price: "₹0",
    period: "14 days",
    description: "Test Scan2Print in your shop with zero risk.",
    features: ["Up to 2 printers", "150 orders / month", "Auto-print Windows Agent", "A4 QR Poster generator"],
    highlight: false,
  },
  {
    name: "Basic",
    price: "₹499",
    period: "/ month",
    description: "Built for single-counter Xerox & stationery shops.",
    features: ["1 printer", "1,000 orders / month", "Smart ID Card & PDF Editor", "Auto document purge"],
    highlight: false,
  },
  {
    name: "Pro",
    price: "₹1,299",
    period: "/ month",
    description: "Best for busy print shops with color + B&W printers.",
    features: ["Up to 5 printers", "5,000 orders / month", "Custom shop logo & branding", "Priority support"],
    highlight: true,
  },
  {
    name: "Business",
    price: "₹2,999",
    period: "/ month",
    description: "High-volume campus & multi-counter print hubs.",
    features: ["Up to 20 printers", "25,000 orders / month", "Custom branding & bulk pricing", "Dedicated onboarding"],
    highlight: false,
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white font-bold shadow-sm">
              S2P
            </div>
            <span className="text-lg font-bold tracking-tight">Scan2Print</span>
          </div>

          <nav className="hidden sm:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#how-it-works" className="hover:text-slate-900">How It Works</a>
            <a href="#features" className="hover:text-slate-900">Features</a>
            <a href="#pricing" className="hover:text-slate-900">Pricing</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 transition"
            >
              Shopkeeper Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-14 space-y-20">
        {/* Hero */}
        <section className="mx-auto max-w-3xl text-center space-y-6">
          <Badge variant="info">Smart QR Printing Automation for Xerox &amp; Print Shops</Badge>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-tight">
            Turn Any Print Shop Into a Self-Service QR Print Station
          </h1>
          <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
            No WhatsApp clutter, no pendrives, no manual cropping. Customers scan your shop QR code,
            crop Aadhaar/PAN/Passport photos themselves, pay at the counter or online, and your Windows PC prints automatically.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition"
            >
              Launch Shopkeeper Portal <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="#pricing"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition"
            >
              View SaaS Plans
            </a>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="space-y-6">
          <div className="text-center space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold">How Scan2Print Works</h2>
            <p className="text-sm text-slate-600">Three automated steps from customer phone to physical paper.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Card className="p-6 space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <QrCode className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold">1. Scan Shop QR</h3>
              <p className="text-sm text-slate-600">
                Display your printable A4 QR poster at the counter. Customers open your branded upload page directly in Chrome or Safari—zero app install required.
              </p>
            </Card>
            <Card className="p-6 space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <Wand2 className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold">2. Smart Edit &amp; Configure</h3>
              <p className="text-sm text-slate-600">
                Customers upload PDFs, DOCX, or photos, auto-crop Aadhaar/PAN/Voter IDs or Passport Photo sheets, pick B&amp;W/Color &amp; copies, and see instant pricing.
              </p>
            </Card>
            <Card className="p-6 space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Printer className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold">3. Auto-Print &amp; Auto-Delete</h3>
              <p className="text-sm text-slate-600">
                Once confirmed, your Windows Local Print Agent sends the PDF straight to your printer and permanently deletes the customer document from storage &amp; database.
              </p>
            </Card>
          </div>
        </section>

        {/* Feature Highlights */}
        <section id="features" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <Card className="p-5 space-y-2">
            <Sparkles className="h-6 w-6 text-blue-600" />
            <h3 className="font-bold">Built-in ID &amp; Photo Editor</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Templates for Aadhaar, PAN, Driving Licence, Voter ID (front + back on A4), and 4/8/12 Passport photo sheets with edge detection and background cleanup.
            </p>
          </Card>
          <Card className="p-5 space-y-2">
            <Store className="h-6 w-6 text-emerald-600" />
            <h3 className="font-bold">Shopkeeper Command Center</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Live print queue, one-click cash confirmation, revenue &amp; page counters, custom per-page/bulk pricing rules, and downloadable A4 QR posters.
            </p>
          </Card>
          <Card className="p-5 space-y-2">
            <Laptop className="h-6 w-6 text-slate-800" />
            <h3 className="font-bold">Windows Local Print Agent</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Lightweight Windows desktop app with secure device pairing, duplicate-print prevention, printer spooler monitoring, and auto-reconnect.
            </p>
          </Card>
          <Card className="p-5 space-y-2">
            <Trash2 className="h-6 w-6 text-rose-600" />
            <h3 className="font-bold">Zero-Storage Auto-Purge</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Customer documents are automatically purged from both private cloud storage and the database the moment printing completes.
            </p>
          </Card>
          <Card className="p-5 space-y-2">
            <CreditCard className="h-6 w-6 text-amber-600" />
            <h3 className="font-bold">Cash &amp; UPI Ready</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Accept Pay-at-Counter cash orders with shopkeeper approval, or enable Razorpay UPI, Cards &amp; NetBanking when ready.
            </p>
          </Card>
          <Card className="p-5 space-y-2">
            <ShieldCheck className="h-6 w-6 text-violet-600" />
            <h3 className="font-bold">English &amp; हिंदी Support</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Mobile-first customer portal with instant English/Hindi language switching so every walk-in customer can print effortlessly.
            </p>
          </Card>
        </section>

        {/* Pricing */}
        <section id="pricing" className="space-y-8">
          <div className="text-center space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold">Simple Monthly Plans for Print Shops</h2>
            <p className="text-sm text-slate-600">Start with a 14-day free trial. Upgrade anytime as your daily print volume grows.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {PLANS.map((plan) => (
              <Card
                key={plan.name}
                className={`p-6 flex flex-col justify-between space-y-5 ${
                  plan.highlight ? "border-2 border-blue-600 shadow-md" : ""
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-base">{plan.name}</h3>
                    {plan.highlight && <Badge variant="info">Popular</Badge>}
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold">{plan.price}</span>
                    <span className="text-xs text-slate-500">{plan.period}</span>
                  </div>
                  <p className="text-xs text-slate-600">{plan.description}</p>
                  <ul className="space-y-2 pt-2 text-xs text-slate-700">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href="/login"
                  className={`block w-full rounded-xl py-2.5 text-center text-xs font-semibold transition ${
                    plan.highlight
                      ? "bg-blue-600 text-white hover:bg-blue-700"
                      : "bg-slate-100 text-slate-900 hover:bg-slate-200"
                  }`}
                >
                  Get Started
                </Link>
              </Card>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-3 px-4 py-6 text-xs text-slate-500">
          <span>© 2026 Scan2Print. Smart QR Printing Automation.</span>
          <Link href="/login" className="font-medium text-slate-700 hover:text-slate-900">
            Shopkeeper Portal
          </Link>
        </div>
      </footer>
    </div>
  );
}
