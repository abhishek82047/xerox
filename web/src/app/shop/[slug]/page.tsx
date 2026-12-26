"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { PDFDocument } from "pdf-lib";
import {
  Camera,
  CheckCircle2,
  CreditCard,
  Download,
  FileCheck2,
  FileText,
  Globe,
  Image as ImageIcon,
  Printer,
  ShieldCheck,
  Trash2,
  Upload,
  Wallet,
  AlertCircle,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { SmartDocumentEditor, type EditorOutput } from "@/components/SmartDocumentEditor";
import { calculateOrderPrice, formatINR } from "@/lib/pricing";
import { t, type Locale } from "@/lib/i18n";
import type {
  ColorMode,
  DuplexMode,
  OrderStatus,
  Orientation,
  PaperSize,
  PrintConfig,
  Printer as PrinterType,
  PricingRule,
} from "@/lib/types";

interface PublicShopData {
  shop: {
    id: string;
    slug: string;
    name: string;
    status: string;
    isOpen: boolean;
    brandColor: string;
    address?: string;
    city?: string;
    phone?: string;
    maxUploadSizeMb: number;
    maxCopiesPerOrder: number;
    completedRetentionMinutes: number;
  };
  paymentOptions?: {
    cashEnabled: boolean;
    onlineEnabled: boolean;
    razorpayKeyId: string | null;
  };
  printers: PrinterType[];
  pricingRules: PricingRule[];
  acceptingOrders: boolean;
  unavailableReason: string | null;
}

interface TrackedOrder {
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
    amountPaise: number;
    totalPages: number;
    copies: number;
    paymentMethod?: string;
    filesPurgedAt?: string;
    failureReason?: string;
    createdAt: string;
    completedAt?: string;
  };
  shopName?: string;
  filesCount: number;
}

function CustomerShopPortalInner() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [locale, setLocale] = useState<Locale>("en");
  const [loading, setLoading] = useState(true);
  const [shopData, setShopData] = useState<PublicShopData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Multi-document Print Queue (Cart) + active editor state
  const [cart, setCart] = useState<Array<{ id: string; file: File; name: string; pageCount: number; isPdf: boolean }>>([]);
  const [frontPreviewUrl, setFrontPreviewUrl] = useState<string | null>(null);
  const [backPreviewUrl, setBackPreviewUrl] = useState<string | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [converting, setConverting] = useState(false);

  const pageCount = Math.max(
    1,
    cart.reduce((sum, item) => sum + item.pageCount, 0)
  );

  // Print config
  const [config, setConfig] = useState<PrintConfig>({
    paperSize: "A4",
    colorMode: "bw",
    duplexMode: "single",
    orientation: "portrait",
    copies: 1,
    pageSelection: "all",
    pageRange: "",
    pagesPerSheet: 1,
  });

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Order & payment state
  const [createdOrder, setCreatedOrder] = useState<{
    orderId: string;
    orderNumber: string;
    amountPaise: number;
    sessionToken: string;
  } | null>(null);
  const [simPaymentModal, setSimPaymentModal] = useState<{
    razorpayOrderId: string;
    amountPaise: number;
  } | null>(null);
  const [tracked, setTracked] = useState<TrackedOrder | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(`/api/shops/${slug}`);
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Shop not found");
          return;
        }
        setShopData(data);
        const defPrinter = data.printers.find((p: PrinterType) => p.isDefault) || data.printers[0];
        if (defPrinter) {
          setConfig((c) => ({
            ...c,
            printerId: defPrinter.id,
            colorMode: defPrinter.supportsColor ? c.colorMode : "bw",
            duplexMode: defPrinter.supportsDuplex ? c.duplexMode : "single",
            paperSize: defPrinter.supportedSizes.includes(c.paperSize) ? c.paperSize : defPrinter.supportedSizes[0],
          }));
        }
      } catch {
        setError("Failed to load shop portal");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [slug]);

  // Poll live order status
  useEffect(() => {
    if (!createdOrder) return;
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/orders/${createdOrder.orderId}?session=${encodeURIComponent(createdOrder.sessionToken)}`
        );
        if (res.ok && active) {
          const data = (await res.json()) as TrackedOrder;
          setTracked(data);
        }
      } catch {
        // ignore transient network errors
      }
    };
    poll();
    const timer = setInterval(poll, 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [createdOrder]);

  const activePrinter = useMemo(() => {
    if (!shopData) return null;
    return shopData.printers.find((p) => p.id === config.printerId) || shopData.printers[0] || null;
  }, [shopData, config.printerId]);

  const price = useMemo(() => {
    if (!shopData) return null;
    return calculateOrderPrice(shopData.pricingRules, config, pageCount);
  }, [shopData, config, pageCount]);

  async function handleFilesChosen(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const files = Array.from(fileList);

    // DOCX conversion path
    if (files.length === 1 && files[0].name.toLowerCase().endsWith(".docx")) {
      setConverting(true);
      try {
        const fd = new FormData();
        fd.append("file", files[0]);
        const res = await fetch("/api/convert/docx", { method: "POST", body: fd });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "DOCX conversion failed");
        }
        const blob = await res.blob();
        const pages = Number(res.headers.get("X-Page-Count") || "1");
        const pdfFile = new File([blob], files[0].name.replace(/\.docx$/i, ".pdf"), { type: "application/pdf" });
        setCart((prev) => [
          ...prev,
          { id: `${Date.now()}-${Math.random()}`, file: pdfFile, name: pdfFile.name, pageCount: pages, isPdf: true },
        ]);
        setFrontPreviewUrl(null);
        setShowEditor(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : "DOCX conversion error");
      } finally {
        setConverting(false);
      }
      return;
    }

    // Single PDF -> add to print queue
    if (files.length === 1 && files[0].type === "application/pdf") {
      try {
        const buf = await files[0].arrayBuffer();
        const pdf = await PDFDocument.load(buf, { ignoreEncryption: true });
        const pages = Math.max(1, pdf.getPageCount());
        setCart((prev) => [
          ...prev,
          { id: `${Date.now()}-${Math.random()}`, file: files[0], name: files[0].name, pageCount: pages, isPdf: true },
        ]);
        setFrontPreviewUrl(null);
        setShowEditor(false);
      } catch {
        setError("Could not read PDF file. Ensure it is not corrupted.");
      }
      return;
    }

    // Multiple files -> merge images/PDFs into a single print-ready PDF and add to queue
    if (files.length > 1) {
      setConverting(true);
      try {
        const merged = await PDFDocument.create();
        for (const f of files) {
          if (f.type === "application/pdf") {
            const src = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
            const copied = await merged.copyPages(src, src.getPageIndices());
            copied.forEach((p) => merged.addPage(p));
          } else if (f.type.startsWith("image/")) {
            const bytes = await f.arrayBuffer();
            const img = f.type === "image/png" ? await merged.embedPng(bytes) : await merged.embedJpg(bytes);
            const page = merged.addPage([595.28, 841.89]);
            const scale = Math.min(555 / img.width, 800 / img.height);
            page.drawImage(img, {
              x: (595.28 - img.width * scale) / 2,
              y: 841.89 - 20 - img.height * scale,
              width: img.width * scale,
              height: img.height * scale,
            });
          }
        }
        const pdfBytes = await merged.save();
        const mergedFile = new File([new Uint8Array(pdfBytes)], `batch-${Date.now()}.pdf`, { type: "application/pdf" });
        setCart((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random()}`,
            file: mergedFile,
            name: `${files.length} combined files`,
            pageCount: merged.getPageCount(),
            isPdf: true,
          },
        ]);
        setFrontPreviewUrl(null);
        setShowEditor(false);
      } catch {
        setError("Failed to combine multiple files into PDF");
      } finally {
        setConverting(false);
      }
      return;
    }

    // Single Image -> open Smart Document Editor (keeps existing cart items!)
    const f = files[0];
    if (f.type.startsWith("image/")) {
      const url = URL.createObjectURL(f);
      setFrontPreviewUrl(url);
      setBackPreviewUrl(null);
      setShowEditor(true);
    } else {
      setError("Unsupported file type. Upload PDF, JPG, PNG, WEBP, or DOCX.");
    }
  }

  function handleEditorExport(out: EditorOutput) {
    setCart((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        file: out.pdfFile,
        name: out.pdfFile.name,
        pageCount: out.pageCount,
        isPdf: true,
      },
    ]);
    setFrontPreviewUrl(null);
    setBackPreviewUrl(null);
    setShowEditor(false);
  }

  function handleRemoveCartItem(id: string) {
    setCart((prev) => prev.filter((item) => item.id !== id));
  }

  function handleCancelEditor() {
    setFrontPreviewUrl(null);
    setBackPreviewUrl(null);
    setShowEditor(false);
    setError(null);
  }

  async function handlePlaceOrder(payMode: "online" | "cash") {
    if (cart.length === 0 || !shopData) return;
    if (!consentAccepted) {
      setError("Please accept the privacy consent checkbox first.");
      return;
    }
    setSubmitting(true);
    setError(null);

    try {
      let finalFile: File;
      let finalPages = 0;

      if (cart.length === 1) {
        finalFile = cart[0].file;
        finalPages = cart[0].pageCount;
      } else {
        const merged = await PDFDocument.create();
        for (const item of cart) {
          const src = await PDFDocument.load(await item.file.arrayBuffer(), { ignoreEncryption: true });
          const copied = await merged.copyPages(src, src.getPageIndices());
          copied.forEach((p) => merged.addPage(p));
        }
        const pdfBytes = await merged.save();
        finalFile = new File([new Uint8Array(pdfBytes)], `scan2print-order-${cart.length}docs.pdf`, {
          type: "application/pdf",
        });
        finalPages = merged.getPageCount();
      }

      const fd = new FormData();
      fd.append("shopSlug", slug);
      fd.append("file", finalFile);
      fd.append("printConfig", JSON.stringify(config));
      fd.append("pageCount", String(finalPages));
      fd.append("isPrintReadyPdf", "true");
      fd.append("consentAccepted", "true");
      if (customerName) fd.append("customerName", customerName);
      if (customerPhone) fd.append("customerPhone", customerPhone);

      const res = await fetch("/api/orders", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Order creation failed");

      const orderInfo = {
        orderId: data.order.id,
        orderNumber: data.order.orderNumber,
        amountPaise: data.order.amountPaise,
        sessionToken: data.customerSessionToken,
      };
      setCreatedOrder(orderInfo);

      if (payMode === "cash") {
        await fetch("/api/payments/cash", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId: orderInfo.orderId,
            customerSessionToken: orderInfo.sessionToken,
          }),
        });
      } else {
        const payRes = await fetch("/api/payments/razorpay/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId: orderInfo.orderId,
            customerSessionToken: orderInfo.sessionToken,
            method: "razorpay_online",
          }),
        });
        const payData = await payRes.json();
        if (!payRes.ok) throw new Error(payData.error || "Payment initialization failed");

        if (payData.mode === "simulated_test") {
          setSimPaymentModal({
            razorpayOrderId: payData.razorpayOrderId,
            amountPaise: payData.amountPaise,
          });
        } else {
          // Load real Razorpay Checkout script & open payment popup
          await new Promise<void>((resolve, reject) => {
            if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve();
            const s = document.createElement("script");
            s.src = "https://checkout.razorpay.com/v1/checkout.js";
            s.onload = () => resolve();
            s.onerror = () => reject(new Error("Failed to load Razorpay Checkout"));
            document.body.appendChild(s);
          });
          const RzpCtor = (window as unknown as { Razorpay: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
          const rzp = new RzpCtor({
            key: payData.keyId,
            amount: payData.amountPaise,
            currency: "INR",
            name: payData.shopName,
            description: `Print Order ${payData.orderNumber}`,
            order_id: payData.razorpayOrderId,
            prefill: {
              name: customerName || undefined,
              contact: customerPhone || undefined,
            },
            handler: async (response: {
              razorpay_order_id: string;
              razorpay_payment_id: string;
              razorpay_signature: string;
            }) => {
              const vRes = await fetch("/api/payments/razorpay/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  orderId: orderInfo.orderId,
                  customerSessionToken: orderInfo.sessionToken,
                  ...response,
                }),
              });
              if (!vRes.ok) {
                const vErr = await vRes.json();
                setError(vErr.error || "Payment verification failed");
              }
            },
          });
          rzp.open();
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to submit order");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSimulateRazorpay(outcome: "success" | "failure") {
    if (!createdOrder || !simPaymentModal) return;
    const res = await fetch("/api/payments/razorpay/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: createdOrder.orderId,
        customerSessionToken: createdOrder.sessionToken,
        razorpay_order_id: simPaymentModal.razorpayOrderId,
        simulateOutcome: outcome,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Payment failed");
    }
    setSimPaymentModal(null);
  }

  function downloadReceipt() {
    if (!tracked) return;
    const lines = [
      `SCAN2PRINT RECEIPT`,
      `===================`,
      `Shop: ${tracked.shopName || slug}`,
      `Order #: ${tracked.order.orderNumber}`,
      `Status: ${tracked.order.status}`,
      `Pages: ${tracked.order.totalPages} x ${tracked.order.copies} copies`,
      `Amount Paid: ${formatINR(tracked.order.amountPaise)}`,
      `Payment Method: ${tracked.order.paymentMethod || "N/A"}`,
      `Created: ${new Date(tracked.order.createdAt).toLocaleString()}`,
      `Document Purged: ${tracked.order.filesPurgedAt ? new Date(tracked.order.filesPurgedAt).toLocaleString() : "Pending print"}`,
    ].join("\n");
    const blob = new Blob([lines], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `receipt-${tracked.order.orderNumber}.txt`;
    a.click();
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 dark:bg-slate-950">
        <div className="mx-auto max-w-2xl space-y-4 animate-pulse">
          <div className="h-24 rounded-2xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800" />
        </div>
      </div>
    );
  }

  if (!shopData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
        <Card className="max-w-md p-6 text-center space-y-2">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="text-lg font-bold">Shop Unavailable</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{error || "Invalid QR code"}</p>
        </Card>
      </div>
    );
  }

  const anyPrinterOnline = shopData.printers.some((p) => p.isOnline);

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 pb-24 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-white font-bold text-sm">
                S2P
              </span>
              <div>
                <h1 className="text-base font-bold leading-tight">{shopData.shop.name}</h1>
                <p className="text-xs text-slate-500">{shopData.shop.address || shopData.shop.city}</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocale(locale === "en" ? "hi" : "en")}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium dark:border-slate-700"
            >
              <Globe className="h-3.5 w-3.5" />
              {locale === "en" ? "हिंदी" : "EN"}
            </button>
          </div>
        </div>

        <div className="mx-auto flex max-w-2xl gap-2 px-4 pb-2.5">
          <Badge variant={shopData.shop.isOpen ? "success" : "danger"}>
            {shopData.shop.isOpen ? t(locale, "shopOpen") : t(locale, "shopClosed")}
          </Badge>
          <Badge variant={anyPrinterOnline ? "info" : "warning"}>
            <Printer className="h-3 w-3" />
            {anyPrinterOnline ? t(locale, "printerOnline") : t(locale, "printerOffline")}
          </Badge>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 p-4">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Live Order Tracking View */}
        {createdOrder ? (
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">{t(locale, "trackingTitle")}</p>
                <h2 className="text-xl font-bold">{createdOrder.orderNumber}</h2>
              </div>
              <Badge variant={tracked?.order.status === "COMPLETED" ? "success" : tracked?.order.status === "FAILED" ? "danger" : "info"}>
                {tracked?.order.status || "PAYMENT_PENDING"}
              </Badge>
            </div>

            {tracked?.order.filesPurgedAt && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                <Trash2 className="h-4 w-4 shrink-0" />
                <span>{t(locale, "autoDeletedBanner")}</span>
              </div>
            )}

            <div className="space-y-2">
              {["PAYMENT_PENDING", "PAID", "QUEUED", "CLAIMED", "PRINT_SUBMITTED", "COMPLETED"].map((step) => {
                const orderList = ["CREATED", "UPLOADED", "CONFIGURED", "PAYMENT_PENDING", "PAID", "QUEUED", "CLAIMED", "PRINT_SUBMITTED", "COMPLETED"];
                const currentIdx = orderList.indexOf(tracked?.order.status || "PAYMENT_PENDING");
                const stepIdx = orderList.indexOf(step);
                const done = currentIdx >= stepIdx;
                return (
                  <div key={step} className="flex items-center gap-3 text-sm">
                    <CheckCircle2 className={`h-4 w-4 ${done ? "text-emerald-600" : "text-slate-300"}`} />
                    <span className={done ? "font-medium" : "text-slate-400"}>{step.replace(/_/g, " ")}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={downloadReceipt}>
                <Download className="h-4 w-4" /> Download Receipt
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setCreatedOrder(null);
                  setTracked(null);
                  setCart([]);
                  setFrontPreviewUrl(null);
                  setBackPreviewUrl(null);
                }}
              >
                Print Another Document
              </Button>
            </div>
          </Card>
        ) : (
          <>
            {/* Upload Section */}
            <Card className="p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold">{t(locale, "uploadTitle")}</h2>
                <p className="text-xs text-slate-500">
                  {t(locale, "uploadHint")} · Max {shopData.shop.maxUploadSizeMb} MB
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 p-3 text-center text-xs font-medium hover:border-blue-500 dark:border-slate-700">
                  <Upload className="h-5 w-5 text-blue-600" />
                  <span>{t(locale, "uploadButton")}</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.docx"
                    className="hidden"
                    onChange={(e) => {
                      handleFilesChosen(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>

                <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 p-3 text-center text-xs font-medium hover:bg-slate-50">
                  <Camera className="h-5 w-5 text-emerald-600" />
                  <span>{t(locale, "cameraButton")}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      handleFilesChosen(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>

                <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 p-3 text-center text-xs font-medium hover:bg-slate-50">
                  <ImageIcon className="h-5 w-5 text-violet-600" />
                  <span>{t(locale, "galleryButton")}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      handleFilesChosen(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>

              {converting && <p className="text-xs text-blue-600">Preparing print-ready PDF...</p>}

              {cart.length > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-700">
                    <span>Print List ({cart.length} document{cart.length > 1 ? "s" : ""} · {pageCount} pg total)</span>
                    <span className="text-[11px] font-normal text-blue-600">+ Add more files above</span>
                  </div>
                  <div className="space-y-1.5">
                    {cart.map((item, idx) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 rounded-lg bg-white p-2 border border-slate-200">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <FileCheck2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          <span className="font-medium truncate">{idx + 1}. {item.name}</span>
                          <Badge>{item.pageCount} pg</Badge>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveCartItem(item.id)}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 shrink-0"
                          aria-label="Delete document"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {showEditor && frontPreviewUrl && (
                <div className="pt-2 border-t border-slate-200">
                  <SmartDocumentEditor
                    frontImageUrl={frontPreviewUrl}
                    backImageUrl={backPreviewUrl}
                    onBackImageUpload={(bf) => setBackPreviewUrl(URL.createObjectURL(bf))}
                    onRemoveBackImage={() => setBackPreviewUrl(null)}
                    onRemoveDocument={handleCancelEditor}
                    onExportPdf={handleEditorExport}
                    onCancel={handleCancelEditor}
                  />
                </div>
              )}
            </Card>

            {/* Print Configuration */}
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">{t(locale, "printConfig")}</h2>
                {activePrinter && (
                  <span className="text-xs text-slate-500">{activePrinter.name}</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <label className="space-y-1">
                  <span className="text-xs text-slate-500">Printer</span>
                  <select
                    value={config.printerId || ""}
                    onChange={(e) => {
                      const p = shopData.printers.find((pr) => pr.id === e.target.value);
                      if (!p) return;
                      setConfig((c) => ({
                        ...c,
                        printerId: p.id,
                        colorMode: p.supportsColor ? c.colorMode : "bw",
                        duplexMode: p.supportsDuplex ? c.duplexMode : "single",
                        paperSize: p.supportedSizes.includes(c.paperSize) ? c.paperSize : p.supportedSizes[0],
                      }));
                    }}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    {shopData.printers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.isOnline ? "Online" : "Offline"})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-xs text-slate-500">Paper Size</span>
                  <select
                    value={config.paperSize}
                    onChange={(e) => setConfig({ ...config, paperSize: e.target.value as PaperSize })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    {(activePrinter?.supportedSizes || ["A4"]).map((sz) => (
                      <option key={sz} value={sz}>{sz}</option>
                    ))}
                  </select>
                </label>

                <div className="space-y-1">
                  <span className="text-xs text-slate-500">Color</span>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={config.colorMode === "bw" ? "primary" : "outline"}
                      onClick={() => setConfig({ ...config, colorMode: "bw" as ColorMode })}
                    >
                      {t(locale, "colorBW")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!activePrinter?.supportsColor}
                      variant={config.colorMode === "color" ? "primary" : "outline"}
                      onClick={() => setConfig({ ...config, colorMode: "color" as ColorMode })}
                    >
                      {t(locale, "colorFull")}
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-xs text-slate-500">Sides</span>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={config.duplexMode === "single" ? "primary" : "outline"}
                      onClick={() => setConfig({ ...config, duplexMode: "single" as DuplexMode })}
                    >
                      {t(locale, "singleSided")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!activePrinter?.supportsDuplex}
                      variant={config.duplexMode === "double" ? "primary" : "outline"}
                      onClick={() => setConfig({ ...config, duplexMode: "double" as DuplexMode })}
                    >
                      {t(locale, "doubleSided")}
                    </Button>
                  </div>
                </div>

                <label className="space-y-1">
                  <span className="text-xs text-slate-500">Orientation</span>
                  <select
                    value={config.orientation}
                    onChange={(e) => setConfig({ ...config, orientation: e.target.value as Orientation })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-xs text-slate-500">{t(locale, "copies")} (Max {shopData.shop.maxCopiesPerOrder})</span>
                  <input
                    type="number"
                    min={1}
                    max={shopData.shop.maxCopiesPerOrder}
                    value={config.copies}
                    onChange={(e) => setConfig({ ...config, copies: Math.max(1, Number(e.target.value)) })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs text-slate-500">Pages</span>
                  <select
                    value={config.pageSelection}
                    onChange={(e) => setConfig({ ...config, pageSelection: e.target.value as "all" | "custom" })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="all">{t(locale, "allPages")} ({pageCount})</option>
                    <option value="custom">{t(locale, "customRange")}</option>
                  </select>
                </label>

                {config.pageSelection === "custom" && (
                  <label className="space-y-1">
                    <span className="text-xs text-slate-500">Page Range (e.g. 1-3, 5)</span>
                    <input
                      type="text"
                      placeholder="1-3, 5"
                      value={config.pageRange || ""}
                      onChange={(e) => setConfig({ ...config, pageRange: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                )}

                <label className="space-y-1">
                  <span className="text-xs text-slate-500">Pages per Sheet</span>
                  <select
                    value={config.pagesPerSheet}
                    onChange={(e) => setConfig({ ...config, pagesPerSheet: Number(e.target.value) as 1 | 2 | 4 })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value={1}>1 page / sheet</option>
                    <option value={2}>2 pages / sheet</option>
                    <option value={4}>4 pages / sheet</option>
                  </select>
                </label>
              </div>
            </Card>

            {/* Privacy & Checkout */}
            <Card className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Your Name (optional)"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
                <input
                  type="tel"
                  placeholder="Phone (optional)"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 space-y-2">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                  <p>{t(locale, "privacyNotice")}</p>
                </div>
                <label className="flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <span>{t(locale, "consentLabel")}</span>
                </label>
              </div>

              {price && (
                <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div>
                    <p className="text-xs text-slate-500">
                      {price.billablePages} billable page(s) · {formatINR(price.unitPricePaise)}/pg
                      {price.bulkApplied && " (Bulk rate!)"}
                    </p>
                    <p className="text-2xl font-bold">{formatINR(price.totalPaise)}</p>
                  </div>
                  <FileText className="h-6 w-6 text-slate-400" />
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5">
                {(shopData.paymentOptions?.cashEnabled ?? true) && (
                  <Button
                    size="lg"
                    disabled={cart.length === 0 || !shopData.acceptingOrders || submitting}
                    onClick={() => handlePlaceOrder("cash")}
                  >
                    <Wallet className="h-4 w-4" />
                    {submitting ? "Placing Order..." : t(locale, "payCounter")}
                  </Button>
                )}
                {shopData.paymentOptions?.onlineEnabled && (
                  <Button
                    size="lg"
                    variant={(shopData.paymentOptions?.cashEnabled ?? true) ? "outline" : "primary"}
                    disabled={cart.length === 0 || !shopData.acceptingOrders || submitting}
                    onClick={() => handlePlaceOrder("online")}
                  >
                    <CreditCard className="h-4 w-4" />
                    {submitting ? "Opening Razorpay..." : t(locale, "payOnline")}
                  </Button>
                )}
              </div>
            </Card>
          </>
        )}
      </main>

      {/* Razorpay Test-Mode Simulator Modal */}
      {simPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg font-bold">Razorpay Test Checkout</h3>
            <p className="text-xs text-slate-500">
              Razorpay Order: <code className="font-mono">{simPaymentModal.razorpayOrderId}</code>
            </p>
            <p className="text-2xl font-bold">{formatINR(simPaymentModal.amountPaise)}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => handleSimulateRazorpay("success")}>Simulate Success</Button>
              <Button variant="danger" onClick={() => handleSimulateRazorpay("failure")}>Simulate Failure</Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function CustomerShopPortalPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading shop portal...</div>}>
      <CustomerShopPortalInner />
    </Suspense>
  );
}
