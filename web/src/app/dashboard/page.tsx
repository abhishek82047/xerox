"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Laptop,
  LogOut,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldOff,
  Trash2,
  XCircle,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { formatINR } from "@/lib/pricing";
import type { AgentDevice, OrderStatus, PrintOrder, Printer as PrinterType, PricingRule, Shop, Subscription, SubscriptionPlan } from "@/lib/types";

interface DashboardResponse {
  shop: Shop;
  subscription: Subscription | null;
  plan: SubscriptionPlan | null;
  printers: PrinterType[];
  pricingRules: PricingRule[];
  agents: AgentDevice[];
  metrics: {
    todayOrders: number;
    pendingOrders: number;
    paidOrders: number;
    printingOrders: number;
    completedOrders: number;
    failedOrders: number;
    todayRevenuePaise: number;
    monthlyRevenuePaise: number;
    totalPagesPrinted: number;
  };
  orders: Array<PrintOrder & { filesCount: number; previewUrl: string | null }>;
  shopPortalUrl: string;
  qrDataUrl: string;
}

export default function ShopkeeperDashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [tab, setTab] = useState<"queue" | "qr" | "agents" | "settings">("queue");
  const [loading, setLoading] = useState(true);
  const [pairingInfo, setPairingInfo] = useState<{ pairingCode: string; expiresAt: string } | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  async function fetchDashboard() {
    try {
      const res = await fetch("/api/shop/dashboard");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchDashboard();
    const timer = setInterval(fetchDashboard, 4000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runOrderAction(orderId: string, action: string) {
    // Optimistic UI update for instant button response
    const optimisticStatus: Record<string, OrderStatus> = {
      confirm_cash: "QUEUED",
      accept: "QUEUED",
      print_now: "QUEUED",
      retry_print: "QUEUED",
      mark_completed: "COMPLETED",
      reject: "CANCELLED",
      cancel: "CANCELLED",
      refund: "REFUNDED",
    };
    const nextStatus = optimisticStatus[action];
    if (nextStatus) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              orders: prev.orders.map((o) =>
                o.id === orderId
                  ? {
                      ...o,
                      status: nextStatus,
                      ...(nextStatus === "COMPLETED" ? { filesCount: 0, previewUrl: null } : {}),
                    }
                  : o
              ),
            }
          : prev
      );
    }

    await fetch(`/api/shop/orders/${orderId}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    fetchDashboard();
  }

  async function generatePairingCode() {
    const res = await fetch("/api/shop/agent/pair-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceName: "Shop Counter PC" }),
    });
    if (res.ok) {
      setPairingInfo(await res.json());
      fetchDashboard();
    }
  }

  async function revokeDevice(deviceId: string) {
    setData((prev) =>
      prev
        ? { ...prev, agents: prev.agents.map((a) => (a.id === deviceId ? { ...a, isRevoked: true, isOnline: false } : a)) }
        : prev
    );
    await fetch(`/api/shop/agent/${deviceId}/revoke`, { method: "POST" });
    fetchDashboard();
  }

  async function toggleShopSetting(patch: Partial<Shop>) {
    setSavingSettings(true);
    setData((prev) => (prev ? { ...prev, shop: { ...prev.shop, ...patch } } : prev));
    try {
      await fetch("/api/shop/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      await fetchDashboard();
    } finally {
      setSavingSettings(false);
    }
  }

  async function downloadQrPosterPdf() {
    if (!data) return;
    const pdf = await PDFDocument.create();
    const pageW = 595.28;
    const pageH = 841.89;
    const page = pdf.addPage([pageW, pageH]); // A4
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const font = await pdf.embedFont(StandardFonts.Helvetica);

    const centerX = (text: string, size: number, f: typeof font) =>
      (pageW - f.widthOfTextAtSize(text, size)) / 2;

    // Soft page background & outer border
    page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: rgb(0.97, 0.98, 1) });
    page.drawRectangle({ x: 24, y: 24, width: pageW - 48, height: pageH - 48, color: rgb(1, 1, 1), borderColor: rgb(0.85, 0.89, 0.96), borderWidth: 1.5 });

    // Top Blue Header Banner
    page.drawRectangle({ x: 24, y: pageH - 165, width: pageW - 48, height: 141, color: rgb(0.11, 0.25, 0.69) });

    const brandText = "SCAN2PRINT";
    page.drawText(brandText, { x: centerX(brandText, 13, fontBold), y: pageH - 58, size: 13, font: fontBold, color: rgb(0.75, 0.86, 1) });

    const shopTitle = data.shop.name.slice(0, 32);
    page.drawText(shopTitle, { x: centerX(shopTitle, 26, fontBold), y: pageH - 98, size: 26, font: fontBold, color: rgb(1, 1, 1) });

    const subTitle = "Scan QR to Upload, Edit IDs & Print Instantly - No App Needed";
    page.drawText(subTitle, { x: centerX(subTitle, 11, font), y: pageH - 128, size: 11, font, color: rgb(0.88, 0.93, 1) });

    // Centered QR Card Frame
    const qrBoxSize = 310;
    const qrBoxX = (pageW - qrBoxSize) / 2;
    const qrBoxY = 310;
    page.drawRectangle({
      x: qrBoxX,
      y: qrBoxY,
      width: qrBoxSize,
      height: qrBoxSize,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.15, 0.39, 0.92),
      borderWidth: 2.5,
    });

    const qrBase64 = data.qrDataUrl.split(",")[1];
    const qrBytes = Uint8Array.from(atob(qrBase64), (c) => c.charCodeAt(0));
    const qrImg = await pdf.embedPng(qrBytes);
    page.drawImage(qrImg, { x: qrBoxX + 20, y: qrBoxY + 20, width: qrBoxSize - 40, height: qrBoxSize - 40 });

    // Scan Pill
    const scanBadge = "POINT YOUR PHONE CAMERA HERE";
    page.drawRectangle({ x: (pageW - 230) / 2, y: 270, width: 230, height: 26, color: rgb(0.15, 0.39, 0.92) });
    page.drawText(scanBadge, { x: centerX(scanBadge, 10, fontBold), y: 279, size: 10, font: fontBold, color: rgb(1, 1, 1) });

    // 4 Step Boxes
    const steps = [
      { num: "1", title: "Scan QR" },
      { num: "2", title: "Upload / Crop" },
      { num: "3", title: "Pay Cash / UPI" },
      { num: "4", title: "Collect Print" },
    ];
    const boxW = 115;
    const gap = 12;
    const totalStepsW = boxW * 4 + gap * 3;
    const startX = (pageW - totalStepsW) / 2;
    steps.forEach((st, idx) => {
      const bx = startX + idx * (boxW + gap);
      page.drawRectangle({
        x: bx,
        y: 175,
        width: boxW,
        height: 68,
        color: rgb(0.96, 0.97, 0.99),
        borderColor: rgb(0.86, 0.9, 0.96),
        borderWidth: 1,
      });
      page.drawText(st.num, { x: bx + (boxW - fontBold.widthOfTextAtSize(st.num, 18)) / 2, y: 215, size: 18, font: fontBold, color: rgb(0.15, 0.39, 0.92) });
      page.drawText(st.title, { x: bx + (boxW - fontBold.widthOfTextAtSize(st.title, 10)) / 2, y: 192, size: 10, font: fontBold, color: rgb(0.1, 0.15, 0.25) });
    });

    // Portal URL
    const urlText = data.shopPortalUrl;
    page.drawText(urlText, { x: centerX(urlText, 9.5, font), y: 135, size: 9.5, font, color: rgb(0.35, 0.42, 0.52) });

    // Privacy Footer Bar
    page.drawRectangle({ x: 48, y: 52, width: pageW - 96, height: 42, color: rgb(0.92, 0.99, 0.95), borderColor: rgb(0.65, 0.92, 0.78), borderWidth: 1 });
    const privText = "100% Privacy: Uploaded documents are automatically deleted right after printing.";
    page.drawText(privText, { x: centerX(privText, 10, fontBold), y: 69, size: 10, font: fontBold, color: rgb(0.04, 0.45, 0.26) });

    const bytes = await pdf.save();
    const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${data.shop.slug}-A4-QR-Poster.pdf`;
    a.click();
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  if (loading || !data) {
    return <div className="p-8 text-sm text-slate-500">Loading shopkeeper dashboard...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white font-bold">
              S2P
            </div>
            <div>
              <h1 className="text-base font-bold">{data.shop.name}</h1>
              <p className="text-xs text-slate-500">
                Plan: {data.plan?.name || "Trial"} ·{" "}
                <Link href={`/shop/${data.shop.slug}`} target="_blank" className="text-blue-600 hover:underline inline-flex items-center gap-1">
                  Customer Portal <ExternalLink className="h-3 w-3" />
                </Link>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={data.shop.isOpen ? "primary" : "outline"}
              onClick={() => toggleShopSetting({ isOpen: !data.shop.isOpen })}
              disabled={savingSettings}
            >
              {data.shop.isOpen ? "Shop Open" : "Shop Closed"}
            </Button>
            <Button
              size="sm"
              variant={data.shop.autoPrintEnabled ? "secondary" : "outline"}
              onClick={() => toggleShopSetting({ autoPrintEnabled: !data.shop.autoPrintEnabled })}
              disabled={savingSettings}
            >
              Auto-Print: {data.shop.autoPrintEnabled ? "ON" : "OFF"}
            </Button>
            <Button
              size="sm"
              variant={data.shop.openingHours?._autoApproveCash === "true" ? "primary" : "outline"}
              onClick={() =>
                toggleShopSetting({
                  openingHours: {
                    ...(data.shop.openingHours || {}),
                    _autoApproveCash: data.shop.openingHours?._autoApproveCash === "true" ? "false" : "true",
                  },
                })
              }
              disabled={savingSettings}
            >
              Auto-Cash: {data.shop.openingHours?._autoApproveCash === "true" ? "ON" : "OFF"}
            </Button>
            <Button size="sm" variant="ghost" onClick={fetchDashboard}>
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="ghost" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 p-4">
        {/* Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
          <Card className="p-4">
            <p className="text-xs text-slate-500">Today&apos;s Orders</p>
            <p className="text-2xl font-bold">{data.metrics.todayOrders}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Pending / Paid Queue</p>
            <p className="text-2xl font-bold">{data.metrics.pendingOrders + data.metrics.paidOrders}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Completed / Failed</p>
            <p className="text-2xl font-bold">
              {data.metrics.completedOrders} <span className="text-sm text-rose-500">/ {data.metrics.failedOrders}</span>
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Today&apos;s Revenue</p>
            <p className="text-2xl font-bold">{formatINR(data.metrics.todayRevenuePaise)}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Monthly Revenue · Pages</p>
            <p className="text-lg font-bold">
              {formatINR(data.metrics.monthlyRevenuePaise)} · {data.metrics.totalPagesPrinted}p
            </p>
          </Card>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          <Button variant={tab === "queue" ? "primary" : "outline"} size="sm" onClick={() => setTab("queue")}>
            <Printer className="h-4 w-4" /> Live Print Queue ({data.orders.length})
          </Button>
          <Button variant={tab === "qr" ? "primary" : "outline"} size="sm" onClick={() => setTab("qr")}>
            <QrCode className="h-4 w-4" /> QR Code & A4 Poster
          </Button>
          <Button variant={tab === "agents" ? "primary" : "outline"} size="sm" onClick={() => setTab("agents")}>
            <Laptop className="h-4 w-4" /> Print Agents & Printers
          </Button>
          <Button variant={tab === "settings" ? "primary" : "outline"} size="sm" onClick={() => setTab("settings")}>
            <Settings className="h-4 w-4" /> Shop Settings & Prices
          </Button>
        </div>

        {/* Queue Tab */}
        {tab === "queue" && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  <tr>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Config</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Storage</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {data.orders.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                        No print orders yet. Share your shop QR code to receive orders.
                      </td>
                    </tr>
                  )}
                  {data.orders.map((ord) => (
                    <tr key={ord.id}>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{ord.orderNumber}</div>
                        <div className="text-xs text-slate-500">{ord.customerName || "Walk-in Customer"}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {ord.printConfig.paperSize} · {ord.printConfig.colorMode.toUpperCase()} · {ord.totalPages}p × {ord.copies}
                      </td>
                      <td className="px-4 py-3 font-medium">
                        {formatINR(ord.amountPaise)}
                        <div className="text-[11px] text-slate-500">{ord.paymentMethod || "pending"}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            ord.status === "COMPLETED"
                              ? "success"
                              : ord.status === "FAILED" || ord.status === "CANCELLED"
                              ? "danger"
                              : "info"
                          }
                        >
                          {ord.status}
                        </Badge>
                        {ord.status === "FAILED" && ord.failureReason && (
                          <div className="mt-1 max-w-[200px] text-[11px] text-rose-600">{ord.failureReason}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {ord.filesPurgedAt ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600">
                            <Trash2 className="h-3.5 w-3.5" /> Purged
                          </span>
                        ) : (
                          <span className="text-slate-500">{ord.filesCount} file(s)</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {ord.previewUrl && (
                            <a href={ord.previewUrl} target="_blank" rel="noreferrer">
                              <Button size="sm" variant="outline">Preview</Button>
                            </a>
                          )}
                          {ord.status === "PAYMENT_PENDING" && ord.paymentMethod === "cash_counter" && (
                            <Button size="sm" onClick={() => runOrderAction(ord.id, "confirm_cash")}>
                              Confirm Cash
                            </Button>
                          )}
                          {ord.status === "PAID" && (
                            <Button size="sm" onClick={() => runOrderAction(ord.id, "print_now")}>
                              Queue Print
                            </Button>
                          )}
                          {ord.status === "FAILED" && (
                            <Button size="sm" variant="outline" onClick={() => runOrderAction(ord.id, "retry_print")}>
                              <RotateCcw className="h-3.5 w-3.5" /> Retry
                            </Button>
                          )}
                          {["QUEUED", "CLAIMED", "PRINT_SUBMITTED"].includes(ord.status) && (
                            <Button size="sm" onClick={() => runOrderAction(ord.id, "mark_completed")}>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Complete & Purge
                            </Button>
                          )}
                          {["PAID", "QUEUED", "FAILED"].includes(ord.status) && (
                            <Button size="sm" variant="danger" onClick={() => runOrderAction(ord.id, "refund")}>
                              Refund
                            </Button>
                          )}
                          {["CREATED", "UPLOADED", "CONFIGURED", "PAYMENT_PENDING"].includes(ord.status) && (
                            <Button size="sm" variant="ghost" onClick={() => runOrderAction(ord.id, "cancel")}>
                              <XCircle className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {/* QR Poster Tab */}
        {tab === "qr" && (
          <Card className="p-6 flex flex-col sm:flex-row items-center gap-6">
            <img src={data.qrDataUrl} alt="Shop QR Code" className="h-56 w-56 rounded-2xl border p-2 bg-white" />
            <div className="space-y-3">
              <h2 className="text-lg font-bold">Your Unique Shop QR Code</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Customers scan this QR to open <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">{data.shopPortalUrl}</code>
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={downloadQrPosterPdf}>
                  <Download className="h-4 w-4" /> Download A4 QR Poster (PDF)
                </Button>
                <a href={data.qrDataUrl} download={`${data.shop.slug}-qr.png`}>
                  <Button variant="outline">Download QR PNG</Button>
                </a>
              </div>
            </div>
          </Card>
        )}

        {/* Print Agents & Printers Tab */}
        {tab === "agents" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Windows Print Agents</h2>
                <Button size="sm" onClick={generatePairingCode}>Generate Pairing Code</Button>
              </div>
              {pairingInfo && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
                  Pairing Code: <strong className="font-mono text-lg tracking-widest">{pairingInfo.pairingCode}</strong>
                  <p className="text-xs text-slate-500">Enter this code in the Windows Local Print Agent within 10 minutes.</p>
                </div>
              )}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                <p className="font-semibold text-slate-800">Install on Shop Windows PC:</p>
                <ol className="list-decimal list-inside space-y-1 text-slate-600">
                  <li>
                    Download &amp; run{" "}
                    <a
                      href="https://github.com/abhishek82047/xerox/releases/latest/download/Scan2PrintAgent.exe"
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-blue-600 hover:underline"
                    >
                      Scan2PrintAgent.exe
                    </a>
                  </li>
                  <li>
                    Install{" "}
                    <a
                      href="https://www.sumatrapdfreader.org/download-free-pdf-viewer"
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-blue-600 hover:underline"
                    >
                      SumatraPDF
                    </a>{" "}
                    (required for silent Windows printing)
                  </li>
                  <li>Enter your Server URL &amp; the Pairing Code above, then select your default printer.</li>
                </ol>
              </div>
              <div className="space-y-2">
                {data.agents.map((ag) => (
                  <div key={ag.id} className="flex items-center justify-between rounded-xl border p-3 text-sm dark:border-slate-800">
                    <div>
                      <div className="font-medium">{ag.deviceName}</div>
                      <div className="text-xs text-slate-500">
                        {ag.isRevoked ? "Revoked" : ag.isOnline ? "Online" : "Offline"} · {ag.osInfo || "Windows"}
                      </div>
                    </div>
                    {!ag.isRevoked && (
                      <Button size="sm" variant="danger" onClick={() => revokeDevice(ag.id)}>
                        <ShieldOff className="h-3.5 w-3.5" /> Revoke
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5 space-y-3">
              <h2 className="font-semibold">Configured Printers</h2>
              {data.printers.map((pr) => (
                <div key={pr.id} className="space-y-2 rounded-xl border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium">{pr.name}</div>
                      <div className="text-xs text-slate-500">
                        {pr.supportedSizes.join(", ")} · {pr.supportsColor ? "Color + B&W" : "B&W Only"} · {pr.supportsDuplex ? "Duplex" : "Single-Sided"}
                      </div>
                    </div>
                    <Badge variant={pr.isOnline ? "success" : "danger"}>{pr.spoolerStatus}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="sm"
                      variant={pr.supportsColor ? "outline" : "primary"}
                      onClick={async () => {
                        await fetch(`/api/shop/printers/${pr.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ supportsColor: !pr.supportsColor }),
                        });
                        fetchDashboard();
                      }}
                    >
                      {pr.supportsColor ? "Switch to B&W Only" : "B&W Only (Enable Color)"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await fetch(`/api/shop/printers/${pr.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ supportsDuplex: !pr.supportsDuplex }),
                        });
                        fetchDashboard();
                      }}
                    >
                      {pr.supportsDuplex ? "Duplex: ON" : "Duplex: OFF"}
                    </Button>
                  </div>
                </div>
              ))}
            </Card>
          </div>
        )}

        {/* Settings Tab */}
        {tab === "settings" && (
          <Card className="p-5 space-y-4">
            <h2 className="font-semibold">Shop Limits, Retention & Pricing</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <label className="space-y-1">
                <span className="text-xs text-slate-500">Max Upload (MB)</span>
                <input
                  type="number"
                  defaultValue={data.shop.maxUploadSizeMb}
                  onBlur={(e) => toggleShopSetting({ maxUploadSizeMb: Number(e.target.value) })}
                  className="w-full rounded-xl border px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-500">Max Copies / Order</span>
                <input
                  type="number"
                  defaultValue={data.shop.maxCopiesPerOrder}
                  onBlur={(e) => toggleShopSetting({ maxCopiesPerOrder: Number(e.target.value) })}
                  className="w-full rounded-xl border px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-500">Failed/Pending Retention (min)</span>
                <input
                  type="number"
                  defaultValue={data.shop.failedRetentionMinutes}
                  onBlur={(e) => toggleShopSetting({ failedRetentionMinutes: Number(e.target.value) })}
                  className="w-full rounded-xl border px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
            </div>

            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-semibold uppercase text-slate-500">Active Pricing Rules</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {data.pricingRules.map((r) => (
                  <div key={r.id} className="rounded-xl border p-3 text-xs dark:border-slate-800">
                    <span className="font-semibold">{r.paperSize} · {r.colorMode.toUpperCase()} · {r.duplexMode}</span>
                    <div className="text-base font-bold mt-1">{formatINR(r.pricePerPagePaise)} / page</div>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}
