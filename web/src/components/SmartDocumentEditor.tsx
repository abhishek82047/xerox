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
  Move,
  Maximize2,
  X,
} from "lucide-react";
import { Button, Badge } from "./ui";

export type DocumentTemplate = "general" | "aadhaar" | "pan" | "dl" | "voter" | "passport";

interface Corner {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export interface SheetPhotoItem {
  id: string;
  label: string;
  srcUrl: string;
  corners: [Corner, Corner, Corner, Corner];
  croppedDataUrl: string;
  aspectRatio: number; // width / height after crop & rotation
  xPct: number; // 0..100 on A4
  yPct: number; // 0..100 on A4
  wPct: number; // 10..96 on A4
  rotation: number;
  brightness: number;
  contrast: number;
  grayscale: boolean;
  bgCleanup: boolean;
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
  { id: "general", label: "Custom A4 Sheet", widthMm: 190, heightMm: 277, icon: "doc" },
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

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function detectEdgesForImage(img: HTMLImageElement): { corners: [Corner, Corner, Corner, Corner]; auto: boolean } {
  const w = 160;
  const h = Math.max(80, Math.round((img.height / img.width) * w));
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const ctx = off.getContext("2d");
  if (!ctx) return { corners: DEFAULT_CORNERS, auto: false };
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
    return {
      corners: [
        { x: nx1, y: ny1 },
        { x: nx2, y: ny1 },
        { x: nx2, y: ny2 },
        { x: nx1, y: ny2 },
      ],
      auto: true,
    };
  }
  return { corners: DEFAULT_CORNERS, auto: false };
}

function renderCroppedCanvas(
  img: HTMLImageElement,
  item: Pick<SheetPhotoItem, "corners" | "rotation" | "brightness" | "contrast" | "grayscale" | "bgCleanup">
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  const minX = Math.min(item.corners[0].x, item.corners[3].x);
  const maxX = Math.max(item.corners[1].x, item.corners[2].x);
  const minY = Math.min(item.corners[0].y, item.corners[1].y);
  const maxY = Math.max(item.corners[2].y, item.corners[3].y);

  const sx = Math.max(0, Math.round(minX * img.width));
  const sy = Math.max(0, Math.round(minY * img.height));
  const sw = Math.max(20, Math.round((maxX - minX) * img.width));
  const sh = Math.max(20, Math.round((maxY - minY) * img.height));

  const rad = (item.rotation * Math.PI) / 180;
  const swap = item.rotation % 180 !== 0;
  c.width = swap ? sh : sw;
  c.height = swap ? sw : sh;

  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.save();
  ctx.filter = `brightness(${100 + item.brightness}%) contrast(${100 + item.contrast}%) ${item.grayscale ? "grayscale(100%)" : ""}`;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(rad);
  ctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();

  if (item.bgCleanup) {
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

export function SmartDocumentEditor({
  frontImageUrl,
  backImageUrl,
  onRemoveDocument,
  onExportPdf,
  onCancel,
}: SmartDocumentEditorProps) {
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const a4Ref = useRef<HTMLDivElement | null>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const [items, setItems] = useState<SheetPhotoItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [template, setTemplate] = useState<DocumentTemplate>("general");
  const [passportCount, setPassportCount] = useState(8);
  const [autoDetected, setAutoDetected] = useState(false);
  const [activeCorner, setActiveCorner] = useState<number | null>(null);
  const [dragState, setDragState] = useState<
    | { type: "move"; itemId: string; startX: number; startY: number; origX: number; origY: number }
    | { type: "resize"; itemId: string; startX: number; origW: number }
    | null
  >(null);
  const [exporting, setExporting] = useState(false);

  const selectedItem = items.find((it) => it.id === selectedId) || items[0] || null;

  // Initialize first photo from frontImageUrl
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const img = await loadImage(frontImageUrl);
      if (cancelled) return;
      imgCacheRef.current.set(frontImageUrl, img);
      const { corners, auto } = detectEdgesForImage(img);
      const base: SheetPhotoItem = {
        id: "photo-1",
        label: "Photo 1",
        srcUrl: frontImageUrl,
        corners,
        croppedDataUrl: "",
        aspectRatio: img.width / img.height,
        xPct: 6,
        yPct: 4,
        wPct: 42,
        rotation: 0,
        brightness: 0,
        contrast: 10,
        grayscale: false,
        bgCleanup: false,
      };
      const cropped = renderCroppedCanvas(img, base);
      base.croppedDataUrl = cropped.toDataURL("image/jpeg", 0.85);
      base.aspectRatio = cropped.width / cropped.height;
      setAutoDetected(auto);
      setItems([base]);
      setSelectedId(base.id);
    })();
    return () => {
      cancelled = true;
    };
  }, [frontImageUrl]);

  // If external backImageUrl is provided, append as Photo 2 side-by-side
  useEffect(() => {
    if (!backImageUrl) return;
    let cancelled = false;
    (async () => {
      const img = await loadImage(backImageUrl);
      if (cancelled) return;
      imgCacheRef.current.set(backImageUrl, img);
      const { corners } = detectEdgesForImage(img);
      const second: SheetPhotoItem = {
        id: "photo-back",
        label: "Back Side",
        srcUrl: backImageUrl,
        corners,
        croppedDataUrl: "",
        aspectRatio: img.width / img.height,
        xPct: 52,
        yPct: 4,
        wPct: 42,
        rotation: 0,
        brightness: 0,
        contrast: 10,
        grayscale: false,
        bgCleanup: false,
      };
      const cropped = renderCroppedCanvas(img, second);
      second.croppedDataUrl = cropped.toDataURL("image/jpeg", 0.85);
      second.aspectRatio = cropped.width / cropped.height;
      setItems((prev) => [...prev.filter((p) => p.id !== "photo-back"), second]);
      setSelectedId(second.id);
      setTemplate((prev) => (prev === "general" ? "aadhaar" : prev));
    })();
    return () => {
      cancelled = true;
    };
  }, [backImageUrl]);

  // Re-render crop canvas whenever selected item changes
  useEffect(() => {
    if (!selectedItem) return;
    const canvas = cropCanvasRef.current;
    const img = imgCacheRef.current.get(selectedItem.srcUrl);
    if (!canvas || !img) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const maxW = 540;
    const scale = Math.min(1, maxW / img.width);
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.filter = `brightness(${100 + selectedItem.brightness}%) contrast(${100 + selectedItem.contrast}%) ${selectedItem.grayscale ? "grayscale(100%)" : ""}`;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    const pts = selectedItem.corners.map((c) => ({ x: c.x * canvas.width, y: c.y * canvas.height }));

    // Darken outside crop area for clear visual crop feedback
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[3].x, pts[3].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.closePath();
    ctx.fill("evenodd");
    ctx.restore();

    ctx.strokeStyle = "#2563eb";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    pts.slice(1).forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    ctx.stroke();

    pts.forEach((p) => {
      ctx.fillStyle = "#2563eb";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    });
  }, [selectedItem]);

  function updateItem(id: string, updater: (prev: SheetPhotoItem) => SheetPhotoItem, refreshCrop = true) {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const next = updater(it);
        if (refreshCrop) {
          const img = imgCacheRef.current.get(next.srcUrl);
          if (img) {
            const cropped = renderCroppedCanvas(img, next);
            next.croppedDataUrl = cropped.toDataURL("image/jpeg", 0.85);
            next.aspectRatio = cropped.width / cropped.height;
          }
        }
        return next;
      })
    );
  }

  async function handleAddPhotoToSameSheet(file: File) {
    const srcUrl = URL.createObjectURL(file);
    const img = await loadImage(srcUrl);
    imgCacheRef.current.set(srcUrl, img);
    const { corners } = detectEdgesForImage(img);

    const idx = items.length;
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const xPct = col === 0 ? 5 : 52;
    const yPct = Math.min(70, 4 + row * 28);

    const newItem: SheetPhotoItem = {
      id: `photo-${Date.now()}`,
      label: `Photo ${idx + 1}`,
      srcUrl,
      corners,
      croppedDataUrl: "",
      aspectRatio: img.width / img.height,
      xPct,
      yPct,
      wPct: 42,
      rotation: 0,
      brightness: 0,
      contrast: 10,
      grayscale: false,
      bgCleanup: false,
    };
    const cropped = renderCroppedCanvas(img, newItem);
    newItem.croppedDataUrl = cropped.toDataURL("image/jpeg", 0.85);
    newItem.aspectRatio = cropped.width / cropped.height;

    setItems((prev) => [...prev, newItem]);
    setSelectedId(newItem.id);
    if (template === "passport") setTemplate("general");
  }

  function handleRemoveItem(id: string) {
    const remaining = items.filter((it) => it.id !== id);
    if (remaining.length === 0) {
      if (onRemoveDocument) onRemoveDocument();
      return;
    }
    setItems(remaining);
    if (selectedId === id) {
      setSelectedId(remaining[0].id);
    }
  }

  function applyTemplatePreset(tplId: DocumentTemplate) {
    setTemplate(tplId);
    if (tplId === "aadhaar" || tplId === "pan" || tplId === "dl" || tplId === "voter") {
      // Real ID card width on A4 (85.6mm / 210mm ≈ 40.8%)
      setItems((prev) =>
        prev.map((it, idx) => ({
          ...it,
          xPct: idx % 2 === 0 ? 7 : 52,
          yPct: 5 + Math.floor(idx / 2) * 26,
          wPct: 41,
        }))
      );
    } else if (tplId === "general") {
      setItems((prev) =>
        prev.map((it, idx) => ({
          ...it,
          xPct: idx % 2 === 0 ? 5 : 52,
          yPct: 4 + Math.floor(idx / 2) * 30,
          wPct: prev.length === 1 ? 84 : 42,
        }))
      );
    }
  }

  // Crop canvas pointer events (supports mouse & mobile touch cleanly)
  function handleCropPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!selectedItem || !cropCanvasRef.current) return;
    const rect = cropCanvasRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    let best = -1;
    let minD = 0.14;
    selectedItem.corners.forEach((c, idx) => {
      const d = Math.hypot(c.x - nx, c.y - ny);
      if (d < minD) {
        minD = d;
        best = idx;
      }
    });
    if (best !== -1) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setActiveCorner(best);
    }
  }

  function handleCropPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (activeCorner === null || !selectedItem || !cropCanvasRef.current) return;
    const rect = cropCanvasRef.current.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
    updateItem(selectedItem.id, (prev) => {
      const next = [...prev.corners] as [Corner, Corner, Corner, Corner];
      // Keep rectangle aligned when dragging a corner so crop is intuitive
      if (activeCorner === 0) {
        next[0] = { x: Math.min(nx, next[1].x - 0.08), y: Math.min(ny, next[3].y - 0.08) };
        next[3] = { ...next[3], x: next[0].x };
        next[1] = { ...next[1], y: next[0].y };
      } else if (activeCorner === 1) {
        next[1] = { x: Math.max(nx, next[0].x + 0.08), y: Math.min(ny, next[2].y - 0.08) };
        next[2] = { ...next[2], x: next[1].x };
        next[0] = { ...next[0], y: next[1].y };
      } else if (activeCorner === 2) {
        next[2] = { x: Math.max(nx, next[3].x + 0.08), y: Math.max(ny, next[1].y + 0.08) };
        next[1] = { ...next[1], x: next[2].x };
        next[3] = { ...next[3], y: next[2].y };
      } else if (activeCorner === 3) {
        next[3] = { x: Math.min(nx, next[2].x - 0.08), y: Math.max(ny, next[0].y + 0.08) };
        next[0] = { ...next[0], x: next[3].x };
        next[2] = { ...next[2], y: next[3].y };
      }
      return { ...prev, corners: next };
    });
  }

  // A4 Sheet Move & Resize pointer handlers
  function handleA4PointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState || !a4Ref.current) return;
    const rect = a4Ref.current.getBoundingClientRect();
    const dxPct = ((e.clientX - dragState.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - (dragState.type === "move" ? dragState.startY : 0)) / rect.height) * 100;

    if (dragState.type === "move") {
      updateItem(
        dragState.itemId,
        (prev) => ({
          ...prev,
          xPct: Math.max(0, Math.min(100 - prev.wPct, dragState.origX + dxPct)),
          yPct: Math.max(0, Math.min(88, dragState.origY + dyPct)),
        }),
        false
      );
    } else if (dragState.type === "resize") {
      updateItem(
        dragState.itemId,
        (prev) => ({
          ...prev,
          wPct: Math.max(15, Math.min(96 - prev.xPct, dragState.origW + dxPct)),
        }),
        false
      );
    }
  }

  async function handleGeneratePrintPdf() {
    if (items.length === 0) return;
    setExporting(true);
    try {
      const pdf = await PDFDocument.create();
      const a4W = 595.28;
      const a4H = 841.89;
      const page = pdf.addPage([a4W, a4H]);

      if (template === "passport" && selectedItem) {
        const img = imgCacheRef.current.get(selectedItem.srcUrl) || (await loadImage(selectedItem.srcUrl));
        const canvas = renderCroppedCanvas(img, selectedItem);
        const bytes = await new Promise<ArrayBuffer>((res) => canvas.toBlob((b) => b!.arrayBuffer().then(res), "image/jpeg", 0.92));
        const embedded = await pdf.embedJpg(bytes);
        const pw = 35 * MM_TO_PT;
        const ph = 45 * MM_TO_PT;
        const marginPt = 10 * MM_TO_PT;
        const gap = 8 * MM_TO_PT;
        const cols = 4;
        for (let i = 0; i < passportCount; i++) {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = marginPt + col * (pw + gap);
          const y = a4H - marginPt - (row + 1) * ph - row * gap;
          if (y > marginPt) page.drawImage(embedded, { x, y, width: pw, height: ph });
        }
      } else {
        // Render every photo item on the A4 sheet at its exact (xPct, yPct, wPct) position & size!
        for (const item of items) {
          const img = imgCacheRef.current.get(item.srcUrl) || (await loadImage(item.srcUrl));
          const canvas = renderCroppedCanvas(img, item);
          const bytes = await new Promise<ArrayBuffer>((res) => canvas.toBlob((b) => b!.arrayBuffer().then(res), "image/jpeg", 0.92));
          const embedded = await pdf.embedJpg(bytes);

          const drawW = (item.wPct / 100) * a4W;
          const drawH = drawW / (canvas.width / canvas.height);
          const x = (item.xPct / 100) * a4W;
          const y = a4H - (item.yPct / 100) * a4H - drawH;
          page.drawImage(embedded, { x, y: Math.max(8, y), width: drawW, height: drawH });
        }
      }

      const pdfBytes = await pdf.save();
      const pdfFile = new File([new Uint8Array(pdfBytes)], `scan2print-${template}.pdf`, { type: "application/pdf" });
      onExportPdf({
        pdfFile,
        pageCount: pdf.getPageCount(),
        previewDataUrl: items[0]?.croppedDataUrl || frontImageUrl,
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Wand2 className="h-4 w-4 text-blue-600 shrink-0" />
          <span className="font-semibold text-sm">Smart Document &amp; A4 Sheet Editor</span>
          {autoDetected && <Badge variant="info">Auto-cropped</Badge>}
        </div>
        <div className="flex items-center gap-1.5">
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
            <Plus className="h-3.5 w-3.5" /> Add Photo to Sheet
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleAddPhotoToSameSheet(f);
                e.target.value = "";
              }}
            />
          </label>
          {onRemoveDocument && (
            <Button size="sm" variant="danger" onClick={onRemoveDocument}>
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>
      </div>

      {/* Photos on Current A4 Sheet */}
      <div className="flex flex-wrap gap-2">
        {items.map((it) => (
          <div
            key={it.id}
            onClick={() => setSelectedId(it.id)}
            className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition ${
              selectedId === it.id ? "border-blue-600 bg-blue-50 text-blue-900" : "border-slate-200 bg-white"
            }`}
          >
            <img src={it.croppedDataUrl || it.srcUrl} alt={it.label} className="h-7 w-9 rounded border object-cover bg-white" />
            <span className="font-medium">{it.label}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleRemoveItem(it.id);
              }}
              className="rounded p-0.5 text-rose-600 hover:bg-rose-100"
              aria-label={`Remove ${it.label}`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Template selector */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => applyTemplatePreset(t.id)}
            className={`flex items-center gap-2 rounded-xl border p-2 text-left text-xs font-medium transition ${
              template === t.id ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-200 hover:bg-slate-50"
            }`}
          >
            {t.icon === "card" ? <CreditCard className="h-4 w-4 shrink-0" /> : t.icon === "photo" ? <UserSquare2 className="h-4 w-4 shrink-0" /> : <FileText className="h-4 w-4 shrink-0" />}
            <span className="leading-tight">{t.label}</span>
          </button>
        ))}
      </div>

      {/* Step 1: Crop Selected Photo */}
      {selectedItem && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="font-medium">1. Drag corners to crop: <strong>{selectedItem.label}</strong></span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  updateItem(selectedItem.id, (prev) => ({
                    ...prev,
                    corners: [
                      { x: 0.01, y: 0.01 },
                      { x: 0.99, y: 0.01 },
                      { x: 0.99, y: 0.99 },
                      { x: 0.01, y: 0.99 },
                    ],
                  }))
                }
                className="font-medium text-slate-500 hover:text-slate-800"
              >
                Full
              </button>
              <button
                type="button"
                onClick={() => {
                  const img = imgCacheRef.current.get(selectedItem.srcUrl);
                  if (!img) return;
                  const { corners } = detectEdgesForImage(img);
                  updateItem(selectedItem.id, (prev) => ({ ...prev, corners }));
                }}
                className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
              >
                <Crop className="h-3.5 w-3.5" /> Auto-Crop
              </button>
            </div>
          </div>
          <div className="relative flex w-full min-w-0 justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2">
            <canvas
              ref={cropCanvasRef}
              onPointerDown={handleCropPointerDown}
              onPointerMove={handleCropPointerMove}
              onPointerUp={() => setActiveCorner(null)}
              onPointerCancel={() => setActiveCorner(null)}
              className="block h-auto w-auto max-h-[260px] max-w-full touch-none rounded-lg cursor-crosshair"
            />
          </div>
        </div>
      )}

      {/* Step 2: Interactive A4 Sheet (Drag to Move & Resize Any Photo!) */}
      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-100/80 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700 flex items-center gap-1.5">
            <Move className="h-3.5 w-3.5 text-blue-600" /> 2. Drag to Move &amp; Resize on A4 Sheet
          </span>
          {selectedItem && template !== "passport" && (
            <label className="flex items-center gap-2">
              <Maximize2 className="h-3.5 w-3.5 text-slate-500" />
              <span>Size ({Math.round(selectedItem.wPct)}%):</span>
              <input
                type="range"
                min={15}
                max={95}
                value={Math.round(selectedItem.wPct)}
                onChange={(e) => {
                  const nextW = Number(e.target.value);
                  updateItem(
                    selectedItem.id,
                    (prev) => ({ ...prev, wPct: Math.min(nextW, 98 - prev.xPct) }),
                    false
                  );
                }}
                className="w-24"
              />
            </label>
          )}
        </div>

        <div className="flex justify-center">
          <div
            ref={a4Ref}
            onPointerMove={handleA4PointerMove}
            onPointerUp={() => setDragState(null)}
            onPointerCancel={() => setDragState(null)}
            className="relative w-64 sm:w-72 aspect-[210/297] overflow-hidden rounded-md border border-slate-300 bg-white shadow-md touch-none select-none"
          >
            {template === "passport" && selectedItem ? (
              <div className="grid grid-cols-4 gap-1 p-2.5">
                {Array.from({ length: passportCount }).map((_, idx) => (
                  <img
                    key={idx}
                    src={selectedItem.croppedDataUrl || selectedItem.srcUrl}
                    alt="Passport"
                    className="aspect-[35/45] w-full rounded-[2px] border border-slate-200 object-cover"
                  />
                ))}
              </div>
            ) : (
              items.map((it) => {
                const isSelected = it.id === selectedId;
                return (
                  <div
                    key={it.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedId(it.id);
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragState({
                        type: "move",
                        itemId: it.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: it.xPct,
                        origY: it.yPct,
                      });
                    }}
                    style={{
                      left: `${it.xPct}%`,
                      top: `${it.yPct}%`,
                      width: `${it.wPct}%`,
                    }}
                    className={`absolute cursor-move rounded-[2px] ${
                      isSelected ? "ring-2 ring-blue-600 z-10" : "ring-1 ring-slate-300"
                    }`}
                  >
                    <img
                      src={it.croppedDataUrl || it.srcUrl}
                      alt={it.label}
                      draggable={false}
                      className="block w-full h-auto pointer-events-none"
                    />
                    {isSelected && (
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDragState({
                            type: "resize",
                            itemId: it.id,
                            startX: e.clientX,
                            origW: it.wPct,
                          });
                        }}
                        title="Drag to resize"
                        className="absolute -bottom-2 -right-2 h-5 w-5 cursor-nwse-resize rounded-full border-2 border-white bg-blue-600 shadow"
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Filters for selected photo */}
      {selectedItem && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
          <label className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1"><SunMedium className="h-3.5 w-3.5" /> Brightness ({selectedItem.brightness})</span>
            <input
              type="range"
              min={-40}
              max={40}
              value={selectedItem.brightness}
              onChange={(e) => updateItem(selectedItem.id, (p) => ({ ...p, brightness: Number(e.target.value) }))}
              className="w-28"
            />
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1"><Contrast className="h-3.5 w-3.5" /> Contrast ({selectedItem.contrast})</span>
            <input
              type="range"
              min={-40}
              max={50}
              value={selectedItem.contrast}
              onChange={(e) => updateItem(selectedItem.id, (p) => ({ ...p, contrast: Number(e.target.value) }))}
              className="w-28"
            />
          </label>

          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => updateItem(selectedItem.id, (p) => ({ ...p, rotation: (p.rotation + 90) % 360 }))}
            >
              <RotateCw className="h-3.5 w-3.5" /> Rotate 90°
            </Button>
            <Button
              type="button"
              size="sm"
              variant={selectedItem.grayscale ? "primary" : "outline"}
              onClick={() => updateItem(selectedItem.id, (p) => ({ ...p, grayscale: !p.grayscale }))}
            >
              Grayscale
            </Button>
            <Button
              type="button"
              size="sm"
              variant={selectedItem.bgCleanup ? "primary" : "outline"}
              onClick={() => updateItem(selectedItem.id, (p) => ({ ...p, bgCleanup: !p.bgCleanup }))}
            >
              <Sparkles className="h-3.5 w-3.5" /> Cleanup Background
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
        </div>
      )}

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="button" onClick={handleGeneratePrintPdf} disabled={exporting}>
          <Check className="h-4 w-4" />
          {exporting ? "Generating Print-Ready PDF..." : "Save A4 Sheet to Print List"}
        </Button>
      </div>
    </div>
  );
}
