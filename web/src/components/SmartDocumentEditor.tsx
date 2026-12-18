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
  Trash2,
  Plus,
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

const DEFAULT_CORNERS: [Corner, Corner, Corner, Corner] = [
  { x: 0.04, y: 0.04 },
  { x: 0.96, y: 0.04 },
  { x: 0.96, y: 0.96 },
  { x: 0.04, y: 0.96 },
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
  const [activeSide, setActiveSide] = useState<"front" | "back">("front");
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

  const [frontCorners, setFrontCorners] = useState<[Corner, Corner, Corner, Corner]>(DEFAULT_CORNERS);
  const [backCorners, setBackCorners] = useState<[Corner, Corner, Corner, Corner]>(DEFAULT_CORNERS);
  const [activeCorner, setActiveCorner] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  const frontImgRef = useRef<HTMLImageElement | null>(null);
  const backImgRef = useRef<HTMLImageElement | null>(null);

  const corners = activeSide === "front" ? frontCorners : backCorners;
  const setCorners = activeSide === "front" ? setFrontCorners : setBackCorners;

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      frontImgRef.current = img;
      detectDocumentEdges(img, "front");
      if (activeSide === "front") renderPreview();
    };
    img.src = frontImageUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frontImageUrl]);

  useEffect(() => {
    if (!backImageUrl) {
      backImgRef.current = null;
      setActiveSide("front");
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      backImgRef.current = img;
      detectDocumentEdges(img, "back");
      setActiveSide("back");
      setTemplate((prev) => (prev === "general" ? "aadhaar" : prev));
    };
    img.src = backImageUrl;
  }, [backImageUrl]);

  function detectDocumentEdges(img: HTMLImageElement, side: "front" | "back") {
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

    const setter = side === "front" ? setFrontCorners : setBackCorners;
    if (strongEdges > 40 && maxX - minX > w * 0.25 && maxY - minY > h * 0.25) {
      const pad = 0.02;
      const nx1 = Math.max(0.01, minX / w - pad);
      const ny1 = Math.max(0.01, minY / h - pad);
      const nx2 = Math.min(0.99, maxX / w + pad);
      const ny2 = Math.min(0.99, maxY / h + pad);
      setter([
        { x: nx1, y: ny1 },
        { x: nx2, y: ny1 },
        { x: nx2, y: ny2 },
        { x: nx1, y: ny2 },
      ]);
      setAutoDetected(true);
    } else {
      setter(DEFAULT_CORNERS);
      setAutoDetected(false);
    }
  }

  useEffect(() => {
    renderPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSide, rotation, brightness, contrast, grayscale, bgCleanup, frontCorners, backCorners, frontImageUrl, backImageUrl]);

  function renderPreview() {
    const canvas = canvasRef.current;
    const img = activeSide === "back" && backImgRef.current ? backImgRef.current : frontImgRef.current;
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

    const activePts = (activeSide === "back" && backImgRef.current ? backCorners : frontCorners).map((c) => ({
      x: c.x * canvas.width,
      y: c.y * canvas.height,
    }));
    ctx.strokeStyle = "#2563eb";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(activePts[0].x, activePts[0].y);
    activePts.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.stroke();

    activePts.forEach((p) => {
      ctx.fillStyle = "#2563eb";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  function processCroppedCanvas(img: HTMLImageElement, cropCorners: [Corner, Corner, Corner, Corner]): HTMLCanvasElement {
    const c = document.createElement("canvas");
    const minX = Math.min(cropCorners[0].x, cropCorners[3].x);
    const maxX = Math.max(cropCorners[1].x, cropCorners[2].x);
    const minY = Math.min(cropCorners[0].y, cropCorners[1].y);
    const maxY = Math.max(cropCorners[2].y, cropCorners[3].y);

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
    if (!frontImgRef.current) return;
    setExporting(true);
    try {
      const pdf = await PDFDocument.create();
      const a4W = 595.28;
      const a4H = 841.89;
      const page = pdf.addPage([a4W, a4H]);

      const frontCanvas = processCroppedCanvas(frontImgRef.current, frontCorners);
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
        const gapPt = 18;
        const totalPairW = backImgRef.current ? cw * 2 + gapPt : cw;
        const xStart = (a4W - totalPairW) / 2;
        for (let i = 0; i < cardsPerA4; i++) {
          const yTop = a4H - marginPt - ch - i * (ch + 20);
          if (yTop < marginPt) break;
          page.drawImage(frontEmbedded, { x: xStart, y: yTop, width: cw, height: ch });

          if (backImgRef.current) {
            const backCanvas = processCroppedCanvas(backImgRef.current, backCorners);
            const backBytes = await new Promise<ArrayBuffer>((res) =>
              backCanvas.toBlob((b) => b!.arrayBuffer().then(res), "image/jpeg", 0.92)
            );
            const backEmbedded = await pdf.embedJpg(backBytes);
            page.drawImage(backEmbedded, { x: xStart + cw + gapPt, y: yTop, width: cw, height: ch });
          }
        }
      } else {
        // General document: if Back Side is uploaded, place Front & Back cleanly on A4!
        const availW = a4W - marginPt * 2;
        const availH = backImgRef.current ? (a4H - marginPt * 3) / 2 : a4H - marginPt * 2;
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

        if (backImgRef.current) {
          const backCanvas = processCroppedCanvas(backImgRef.current, backCorners);
          const backBytes = await new Promise<ArrayBuffer>((res) =>
            backCanvas.toBlob((b) => b!.arrayBuffer().then(res), "image/jpeg", 0.92)
          );
          const backEmbedded = await pdf.embedJpg(backBytes);
          const bRatio =
            fitMode === "fit"
              ? Math.min(availW / backCanvas.width, availH / backCanvas.height)
              : 0.72;
          const bW = Math.min(availW, backCanvas.width * bRatio);
          const bH = Math.min(availH, backCanvas.height * bRatio);
          page.drawImage(backEmbedded, {
            x: (a4W - bW) / 2,
            y: a4H - marginPt * 2 - drawH - bH,
            width: bW,
            height: bH,
          });
        }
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
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const img = activeSide === "back" && backImgRef.current ? backImgRef.current : frontImgRef.current;
              if (img) detectDocumentEdges(img, activeSide);
            }}
          >
            <Crop className="h-3.5 w-3.5" /> Re-detect
          </Button>
          {onRemoveDocument && (
            <Button size="sm" variant="danger" onClick={onRemoveDocument}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          )}
        </div>
      </div>

      {/* Front + Back Side-by-Side Slots */}
      <div className="grid grid-cols-2 gap-2">
        <div
          onClick={() => setActiveSide("front")}
          className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-2 text-xs transition ${
            activeSide === "front" ? "border-blue-600 bg-blue-50/70" : "border-slate-200 bg-white"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <img src={frontImageUrl} alt="Front side" className="h-10 w-12 rounded-md border object-cover bg-white shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold truncate">Front Side</p>
              <p className="text-[11px] text-emerald-700">Added ✓</p>
            </div>
          </div>
          {onRemoveDocument && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemoveDocument();
              }}
              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
              title="Delete Document"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {backImageUrl ? (
          <div
            onClick={() => setActiveSide("back")}
            className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-2 text-xs transition ${
              activeSide === "back" ? "border-blue-600 bg-blue-50/70" : "border-slate-200 bg-white"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <img src={backImageUrl} alt="Back side" className="h-10 w-12 rounded-md border object-cover bg-white shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold truncate">Back Side</p>
                <p className="text-[11px] text-emerald-700">Added ✓</p>
              </div>
            </div>
            {onRemoveBackImage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveBackImage();
                }}
                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                title="Remove Back Side"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ) : (
          <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-2 text-xs font-semibold text-blue-600 hover:border-blue-500">
            <Plus className="h-4 w-4 shrink-0" />
            <span>Add Back Side</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const bf = e.target.files?.[0];
                if (bf && onBackImageUpload) onBackImageUpload(bf);
                e.target.value = "";
              }}
            />
          </label>
        )}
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

      {/* Interactive Crop Canvas */}
      <div className="space-y-1">
        <p className="text-center text-[11px] text-slate-500">
          Tap Front or Back above to crop, rotate, or adjust ({activeSide === "front" ? "Editing Front" : "Editing Back"})
        </p>
        <div className="relative flex w-full min-w-0 justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={() => setActiveCorner(null)}
            onPointerLeave={() => setActiveCorner(null)}
            className="block max-h-[280px] w-full max-w-full object-contain touch-none rounded-lg cursor-crosshair"
          />
        </div>
      </div>

      {/* Live A4 Print Sheet Preview (Side-by-Side ID Cards / Passport Grid) */}
      <div className="flex flex-col items-center gap-1.5 rounded-xl bg-slate-100/80 p-3">
        <div className="w-40 sm:w-44 aspect-[210/297] rounded-md border border-slate-300 bg-white p-2.5 shadow-sm flex flex-col gap-2">
          {template === "passport" ? (
            <div className="grid grid-cols-4 gap-1">
              {Array.from({ length: passportCount }).map((_, idx) => (
                <img
                  key={idx}
                  src={frontImageUrl}
                  alt="Passport"
                  className="aspect-[35/45] w-full rounded-[2px] border border-slate-200 object-cover"
                  style={{ filter: `brightness(${100 + brightness}%) contrast(${100 + contrast}%) ${grayscale ? "grayscale(100%)" : ""}` }}
                />
              ))}
            </div>
          ) : template === "aadhaar" || template === "pan" || template === "dl" || template === "voter" ? (
            Array.from({ length: cardsPerA4 }).map((_, rowIdx) => (
              <div key={rowIdx} className="grid grid-cols-2 gap-1.5">
                <img
                  src={frontImageUrl}
                  alt="Front"
                  className="aspect-[85.6/54] w-full rounded-[2px] border border-slate-200 object-cover"
                  style={{ filter: `brightness(${100 + brightness}%) contrast(${100 + contrast}%) ${grayscale ? "grayscale(100%)" : ""}` }}
                />
                {backImageUrl ? (
                  <img
                    src={backImageUrl}
                    alt="Back"
                    className="aspect-[85.6/54] w-full rounded-[2px] border border-slate-200 object-cover"
                    style={{ filter: `brightness(${100 + brightness}%) contrast(${100 + contrast}%) ${grayscale ? "grayscale(100%)" : ""}` }}
                  />
                ) : (
                  <div className="aspect-[85.6/54] w-full rounded-[2px] border border-dashed border-slate-200 bg-slate-50" />
                )}
              </div>
            ))
          ) : (
            <div className="flex flex-col gap-2">
              <img
                src={frontImageUrl}
                alt="Document Front"
                className="max-h-24 w-full rounded-[2px] object-contain"
                style={{ filter: `brightness(${100 + brightness}%) contrast(${100 + contrast}%) ${grayscale ? "grayscale(100%)" : ""}` }}
              />
              {backImageUrl && (
                <img
                  src={backImageUrl}
                  alt="Document Back"
                  className="max-h-24 w-full rounded-[2px] object-contain"
                  style={{ filter: `brightness(${100 + brightness}%) contrast(${100 + contrast}%) ${grayscale ? "grayscale(100%)" : ""}` }}
                />
              )}
            </div>
          )}
        </div>
        <span className="text-[11px] font-medium text-slate-600">
          {template === "passport"
            ? `A4 sheet · ${passportCount} Passport Photos`
            : template === "general"
            ? "A4 sheet · Fit to page preview"
            : "A4 page · Real ID card size (Front & Back side-by-side)"}
        </span>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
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
            <select value={passportCount} onChange={(e) => setPassportCount(Number(e.target.value))} className="rounded-lg border px-2 py-1 bg-white">
              <option value={4}>4 Photos</option>
              <option value={8}>8 Photos</option>
              <option value={12}>12 Photos</option>
            </select>
          </label>
        )}

        {(template === "aadhaar" || template === "pan" || template === "dl" || template === "voter") && (
          <label className="flex items-center justify-between gap-2">
            <span>Cards per A4 Sheet:</span>
            <select value={cardsPerA4} onChange={(e) => setCardsPerA4(Number(e.target.value))} className="rounded-lg border px-2 py-1 bg-white">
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
