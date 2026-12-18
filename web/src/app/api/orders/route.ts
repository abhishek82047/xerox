import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { backendStore } from "@/lib/backend/store";
import { checkRateLimit, signToken, validateUploadedFile } from "@/lib/security";
import type { PrintConfig } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    const rl = checkRateLimit(`create-order:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many upload requests. Please wait a minute." }, { status: 429 });
    }

    const formData = await req.formData();
    const shopSlug = String(formData.get("shopSlug") || "");
    const consentAccepted = String(formData.get("consentAccepted") || "") === "true";
    const file = formData.get("file") as File | null;
    const rawConfig = String(formData.get("printConfig") || "{}");
    const customerName = String(formData.get("customerName") || "").trim() || undefined;
    const customerPhone = String(formData.get("customerPhone") || "").trim() || undefined;
    const isPrintReadyPdf = String(formData.get("isPrintReadyPdf") || "false") === "true";

    if (!shopSlug || !file) {
      return NextResponse.json({ error: "shopSlug and file are required" }, { status: 400 });
    }
    if (!consentAccepted) {
      return NextResponse.json({ error: "Customer privacy consent is required" }, { status: 400 });
    }

    const shop = await backendStore.getShopBySlug(shopSlug);
    if (!shop) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }
    if (!shop.isOpen) {
      return NextResponse.json({ error: "Shop is currently closed" }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const validation = validateUploadedFile(bytes, file.type, shop.maxUploadSizeMb * 1024 * 1024);
    if (!validation.valid || !validation.detectedMime) {
      return NextResponse.json({ error: validation.reason || "Invalid file" }, { status: 400 });
    }

    let pageCount = parseInt(String(formData.get("pageCount") || "1"), 10) || 1;
    if (validation.detectedMime === "application/pdf") {
      try {
        const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        pageCount = Math.max(1, pdfDoc.getPageCount());
      } catch {
        return NextResponse.json({ error: "Invalid or corrupted PDF file" }, { status: 400 });
      }
    }

    const parsedConfig = JSON.parse(rawConfig) as Partial<PrintConfig>;
    const printConfig: PrintConfig = {
      paperSize: parsedConfig.paperSize || "A4",
      colorMode: parsedConfig.colorMode || "bw",
      duplexMode: parsedConfig.duplexMode || "single",
      orientation: parsedConfig.orientation || "portrait",
      copies: Math.max(1, Math.min(parsedConfig.copies || 1, shop.maxCopiesPerOrder)),
      pageSelection: parsedConfig.pageSelection || "all",
      pageRange: parsedConfig.pageRange || "",
      pagesPerSheet: parsedConfig.pagesPerSheet || 1,
      printerId: parsedConfig.printerId,
    };

    const customerSessionToken = crypto.randomBytes(24).toString("hex");
    const { order, file: orderFile } = await backendStore.createOrderWithFile({
      shopId: shop.id,
      customerSessionToken,
      customerName,
      customerPhone,
      printConfig,
      fileBuffer: bytes,
      fileType: validation.detectedMime,
      pageCount,
      isPrintReadyPdf,
    });

    const previewToken = signToken({ sub: orderFile.id, purpose: "download", shopId: shop.id }, 300);

    return NextResponse.json(
      {
        order,
        file: {
          id: orderFile.id,
          fileType: orderFile.fileType,
          fileSizeBytes: orderFile.fileSizeBytes,
          pageCount: orderFile.pageCount,
          checksumSha256: orderFile.checksumSha256,
          previewUrl: `/api/files/${orderFile.id}?token=${previewToken}`,
        },
        customerSessionToken,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create order";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
