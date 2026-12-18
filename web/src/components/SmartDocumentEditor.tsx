"use client";

import React, { useEffect, useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";
import {
  Crop,
  RotateCw,
  Sparkles,
  SunMedium,
  Contrast,
  Check,
  Wand2,
  CreditCard,
  UserSquare2,
  FileText,
} from "lucide-react";
import { Button, Badge } from "./ui";

export type DocumentTemplate = "general" | "aadhaar" | "pan" | "dl" | "voter" | "passport";

interface Corner {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export interface EditorOutput {
  pdfFile: File;
  pageCount: number;
  previewDataUrl: string;
}

interface SmartDocumentEditorProps {
  frontImageUrl: string;
  backImageUrl?: string | null;
  onBackImageUpload?: (file: File) => void;
  onRemoveBackImage?: () => void;
  onRemoveDocument?: () => void;
  onExportPdf: (output: EditorOutput) => void;
  onCancel?: () => void;
}

const TEMPLATES: Array<{ id: DocumentTemplate; label: string; widthMm: number; heightMm: number; icon: "card" | "photo" | "doc" }> = [
  { id: "general", label: "General Document", widthMm: 190, heightMm: 277, icon: "doc" },
  { id: "aadhaar", label: "Aadhaar Card", widthMm: 85.6, heightMm: 53.98, icon: "card" },
  { id: "pan", label: "PAN Card", widthMm: 85.6, heightMm: 53.98, icon: "card" },
  { id: "dl", label: "Driving Licence", widthMm: 85.6, heightMm: 53.98, icon: "card" },
  { id: "voter", label: "Voter ID", widthMm: 85.6, heightMm: 53.98, icon: "card" },
  { id: "passport", label: "Passport Photo Sheet", widthMm: 35, heightMm: 45, icon: "photo" },
];

const MM_TO_PT = 2.83465;

export function SmartDocumentEditor({
  frontImageUrl,
  backImageUrl,
  onBackImageUpload,
  onRemoveBackImage,
  onRemoveDocument,
  onExportPdf,
  onCancel,
}: SmartDocumentEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [template, setTemplate] = useState<DocumentTemplate>("general");
  const [rotation, setRotation] = useState(0);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(10);
  const [grayscale, setGrayscale] = useState(false);
  const [bgCleanup, setBgCleanup] = useState(false);
  const [fitMode, setFitMode] = useState<"fit" | "actual">("fit");
  const [marginMm, setMarginMm] = useState(10);
  const [passportCount, setPassportCount] = useState(8);
  const [cardsPerA4, setCardsPerA4] = useState(1);
  const [autoDetected, setAutoDetected] = useState(false);
  const [corners, setCorners] = useState<[Corner, Corner, Corner, Corner]>([
    { x: 0.05, y: 0.05 },
    { x: 0.95, y: 0.05 },
    { x: 0.95, y: 0.95 },
    { x: 0.05, y: 0.95 },
  ]);
  const [activeCorner, setActiveCorner] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const backImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      detectDocumentEdges(img);
    };
    img.src = frontImageUrl;
  }, [frontImageUrl]);

  useEffect(() => {
    if (!backImageUrl) {
      backImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      backImgRef.current = img;
    };
    img.src = backImageUrl;
  }, [backImageUrl]);

  function detectDocumentEdges(img: HTMLImageElement) {
    // Fast Sobel-based bounding-box edge detection with safe margin fallback
    const w = 160;
    const h = Math.max(80, Math.round((img.height / img.width) * w));
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const ctx = off.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    let minX = w, minY = h, maxX = 0, maxY = 0;
    let strongEdges = 0;

    const luma = (x: number, y: number) => {
      const i = (y * w + x) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    };

    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const gx = Math.abs(luma(x + 1, y) - luma(x - 1, y));
        const gy = Math.abs(luma(x, y + 1) - luma(x, y - 1));
        if (gx + gy > 42) {
          strongEdges++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (strongEdges > 40 && maxX - minX > w * 0.25 && maxY - minY > h * 0.25) {
      const pad = 0.02;
      const nx1 = Math.max(0.01, minX / w - pad);
      const ny1 = Math.max(0.01, minY / h - pad);
      const nx2 = Math.min(0.99, maxX / w + pad);
      const ny2 = Math.min(0.99, maxY / h + pad);
      setCorners([
        { x: nx1, y: ny1 },
        { x: nx2, y: ny1 },
        { x: nx2, y: ny2 },
        { x: nx1, y: ny2 },
      ]);
      setAutoDetected(true);
    } else {
      setAutoDetected(false);
    }
  }

  useEffect(() => {
    renderPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rotation, brightness, contrast, grayscale, bgCleanup, corners, frontImageUrl]);

  function renderPreview() {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const maxW = 540;
    const scale = Math.min(1, maxW / img.width);
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.filter = `brightness(${100 + brightness}%) contrast(${100 + contrast}%) ${grayscale ? "grayscale(100%)" : ""}`;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    if (bgCleanup) {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const avg = (d[i] + d[i + 1] + d[i + 2]) / 3;
        if (avg > 195) {
          d[i] = 255;
          d[i + 1] = 255;
          d[i + 2] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    // Draw crop polygon & 4 corner handles
    const pts = corners.map((c) => ({ x: c.x * canvas.width, y: c.y * canvas.height }));
    ctx.strokeStyle = "#2563eb";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    pts.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.stroke();

    pts.forEach((p) => {
      ctx.fillStyle = "#2563eb";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  function processCroppedCanvas(img: HTMLImageElement, useCorners: boolean): HTMLCanvasElement {
    const c = document.createElement("canvas");
    const minX = useCorners ? Math.min(corners[0].x, corners[3].x) : 0;
    const maxX = useCorners ? Math.max(corners[1].x, corners[2].x) : 1;
    const minY = useCorners ? Math.min(corners[0].y, corners[1].y) : 0;
    const maxY = useCorners ? Math.max(corners[2].y, corners[3].y) : 1;

    const sx = Math.max(0, Math.round(minX * img.width));
    const sy = Math.max(0, Math.round(minY * img.height));
    const sw = Math.max(20, Math.round((maxX - minX) * img.width));
    const sh = Math.max(20, Math.round((maxY - minY) * img.height));

    const rad = (rotation * Math.PI) / 180;
    const swap = rotation % 180 !== 0;
    c.width = swap ? sh : sw;
    c.height = swap ? sw : sh;

    const ctx = c.getContext("2d")!;
    ctx.save();
    ctx.filter = `brightness(${100 + brightness}%) contrast(${100 + contrast}%) ${grayscale ? "grayscale(100%)" : ""}`;
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
    ctx.restore();

    if (bgCleanup) {
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const avg = (d[i] + d[i + 1] + d[i + 2]) / 3;
        if (avg > 195) {
          d[i] = 255;
          d[i + 1] = 255;
          d[i + 2] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }
    return c;
  }

  async function handleGeneratePrintPdf() {
    if (!imgRef.current) return;
    setExporting(true);
    try {
      const pdf = await PDFDocument.create();
      const a4W = 595.28;
      const a4H = 841.89;
      const page = pdf.addPage([a4W, a4H]);

      const frontCanvas = processCroppedCanvas(imgRef.current, true);
      const frontBytes = await new Promise<ArrayBuffer>((res) =>
        frontCanvas.toBlob((b) => b!.arrayBuffer().then(res), "image/jpeg", 0.92)
      );
      const frontEmbedded = await pdf.embedJpg(frontBytes);

      const tpl = TEMPLATES.find((t) => t.id === template)!;
      const marginPt = marginMm * MM_TO_PT;

      if (template === "passport") {
        const pw = tpl.widthMm * MM_TO_PT;
        const ph = tpl.heightMm * MM_TO_PT;
        const gap = 8 * MM_TO_PT;
        const cols = 4;
        for (let i = 0; i < passportCount; i++) {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = marginPt + col * (pw + gap);
          const y = a4H - marginPt - (row + 1) * ph - row * gap;
          if (y > marginPt) {
            page.drawImage(frontEmbedded, { x, y, width: pw, height: ph });
          }
        }
      } else if (template === "aadhaar" || template === "pan" || template === "dl" || template === "voter") {
        const cw = tpl.widthMm * MM_TO_PT;
        const ch = tpl.heightMm * MM_TO_PT;
        for (let i = 0; i < cardsPerA4; i++) {
          const yTop = a4H - marginPt - ch - i * (ch + 20);
          if (yTop < marginPt) break;
          page.drawImage(frontEmbedded, { x: marginPt, y: yTop, width: cw, height: ch });

          if (backImgRef.current) {
            const backCanvas = processCroppedCanvas(backImgRef.current, false);
            const backBytes = await new Promise<ArrayBuffer>((res) =>
              backCanvas.toBlob((b) => b!.arrayBuffer().then(res), "image/jpeg", 0.92)
            );
            const backEmbedded = await pdf.embedJpg(backBytes);
            page.drawImage(backEmbedded, { x: marginPt + cw + 18, y: yTop, width: cw, height: ch });
          }
        }
      } else {
        const availW = a4W - marginPt * 2;
        const availH = a4H - marginPt * 2;
        const ratio =
          fitMode === "fit"
            ? Math.min(availW / frontCanvas.width, availH / frontCanvas.height)
            : 0.72;
        const drawW = Math.min(availW, frontCanvas.width * ratio);
        const drawH = Math.min(availH, frontCanvas.height * ratio);
        page.drawImage(frontEmbedded, {
          x: (a4W - drawW) / 2,
          y: a4H - marginPt - drawH,
          width: drawW,
          height: drawH,
        });
      }

      const pdfBytes = await pdf.save();
      const pdfFile = new File([new Uint8Array(pdfBytes)], `scan2print-${template}.pdf`, { type: "application/pdf" });
      onExportPdf({
        pdfFile,
        pageCount: pdf.getPageCount(),
        previewDataUrl: frontCanvas.toDataURL("image/jpeg", 0.85),
      });
    } finally {
      setExporting(false);
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    let best = -1;
    let minD = 0.08;
    corners.forEach((c, idx) => {
      const d = Math.hypot(c.x - nx, c.y - ny);
      if (d < minD) {
        minD = d;
        best = idx;
      }
    });
    if (best !== -1) setActiveCorner(best);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (activeCorner === null || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
    setCorners((prev) => {
      const next = [...prev] as [Corner, Corner, Corner, Corner];
      next[activeCorner] = { x: nx, y: ny };
      return next;
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Wand2 className="h-4 w-4 text-blue-600 shrink-0" />
          <span className="font-semibold text-sm">Smart Document Editor</span>
          {autoDetected && <Badge variant="info">Auto-detected</Badge>}
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => imgRef.current && detectDocumentEdges(imgRef.current)}>
            <Crop className="h-3.5 w-3.5" /> Re-detect
          </Button>
          {onRemoveDocument && (
            <Button size="sm" variant="danger" onClick={onRemoveDocument}>
              Delete
            </Button>
          )}
        </div>
      </div>

      {/* Template selector */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTemplate(t.id)}
            className={`flex items-center gap-2 rounded-xl border p-2.5 text-left text-xs font-medium transition ${
              template === t.id
                ? "border-blue-600 bg-blue-50 text-blue-800"
                : "border-slate-200 hover:bg-slate-50"
            }`}
          >
            {t.icon === "card" ? <CreditCard className="h-4 w-4 shrink-0" /> : t.icon === "photo" ? <UserSquare2 className="h-4 w-4 shrink-0" /> : <FileText className="h-4 w-4 shrink-0" />}
            <span className="leading-tight">{t.label}</span>
          </button>
        ))}
      </div>

      {/* Back side upload & preview box for ID cards */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs">
        {backImageUrl ? (
          <div className="flex w-full items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <img src={backImageUrl} alt="Back side" className="h-10 w-14 rounded-md border object-cover bg-white" />
              <div>
                <p className="font-semibold text-emerald-700">Back Side Added ✓</p>
                <p className="text-[11px] text-slate-500">Will be placed beside Front on A4</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {onBackImageUpload && (
                <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium hover:bg-slate-100">
                  Replace
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const bf = e.target.files?.[0];
                      if (bf) onBackImageUpload(bf);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
              {onRemoveBackImage && (
                <button
                  type="button"
                  onClick={onRemoveBackImage}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-medium text-rose-700"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-slate-600">Optional: Add back side for ID card Front + Back A4 sheet</span>
            {onBackImageUpload && (
              <label className="shrink-0 cursor-pointer rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700">
                + Add Back Side
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const bf = e.target.files?.[0];
                    if (bf) onBackImageUpload(bf);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
        )}
      </div>

      {/* Interactive Crop Canvas */}
      <div className="relative flex w-full justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setActiveCorner(null)}
          onPointerLeave={() => setActiveCorner(null)}
          style={{ maxWidth: "100%", height: "auto" }}
          className="max-h-[320px] w-auto touch-none rounded-lg cursor-crosshair"
        />
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50 text-xs">
        <label className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1"><SunMedium className="h-3.5 w-3.5" /> Brightness ({brightness})</span>
          <input type="range" min={-40} max={40} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-28" />
        </label>
        <label className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1"><Contrast className="h-3.5 w-3.5" /> Contrast ({contrast})</span>
          <input type="range" min={-40} max={50} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-28" />
        </label>

        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="button" size="sm" variant="outline" onClick={() => setRotation((r) => (r + 90) % 360)}>
            <RotateCw className="h-3.5 w-3.5" /> Rotate 90°
          </Button>
          <Button type="button" size="sm" variant={grayscale ? "primary" : "outline"} onClick={() => setGrayscale(!grayscale)}>
            Grayscale
          </Button>
          <Button type="button" size="sm" variant={bgCleanup ? "primary" : "outline"} onClick={() => setBgCleanup(!bgCleanup)}>
            <Sparkles className="h-3.5 w-3.5" /> Cleanup Background
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setFitMode(fitMode === "fit" ? "actual" : "fit")}>
            Mode: {fitMode === "fit" ? "Fit to Page" : "Actual Size"}
          </Button>
        </div>

        {template === "passport" && (
          <label className="flex items-center justify-between gap-2">
            <span>Photos on A4 Sheet:</span>
            <select value={passportCount} onChange={(e) => setPassportCount(Number(e.target.value))} className="rounded-lg border px-2 py-1 dark:bg-slate-900">
              <option value={4}>4 Photos</option>
              <option value={8}>8 Photos</option>
              <option value={12}>12 Photos</option>
            </select>
          </label>
        )}

        {(template === "aadhaar" || template === "pan" || template === "dl" || template === "voter") && (
          <label className="flex items-center justify-between gap-2">
            <span>Cards per A4 Sheet:</span>
            <select value={cardsPerA4} onChange={(e) => setCardsPerA4(Number(e.target.value))} className="rounded-lg border px-2 py-1 dark:bg-slate-900">
              <option value={1}>1 Card (Front + Back)</option>
              <option value={2}>2 Cards on A4</option>
              <option value={3}>3 Cards on A4</option>
            </select>
          </label>
        )}

        <label className="flex items-center justify-between gap-2">
          <span>Page Margin ({marginMm} mm):</span>
          <input type="range" min={5} max={25} value={marginMm} onChange={(e) => setMarginMm(Number(e.target.value))} className="w-28" />
        </label>
      </div>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Skip Editor
          </Button>
        )}
        <Button type="button" onClick={handleGeneratePrintPdf} disabled={exporting}>
          <Check className="h-4 w-4" />
          {exporting ? "Generating Print-Ready PDF..." : "Apply & Generate Print-Ready PDF"}
        </Button>
      </div>
    </div>
  );
}
