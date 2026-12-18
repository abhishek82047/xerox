import { NextRequest, NextResponse } from "next/server";
import mammoth from "mammoth";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No DOCX file provided" }, { status: 400 });
    }
    const buf = Buffer.from(await file.arrayBuffer());
    // DOCX is a ZIP archive starting with PK\x03\x04
    if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
      return NextResponse.json({ error: "Invalid DOCX file format" }, { status: 400 });
    }
    if (buf.length > 15 * 1024 * 1024) {
      return NextResponse.json({ error: "DOCX file exceeds 15 MB limit" }, { status: 400 });
    }

    const result = await mammoth.extractRawText({ buffer: buf });
    const text = (result.value || "").trim() || "(Empty document)";

    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontSize = 11;
    const lineHeight = 16;
    const margin = 50;
    const pageWidth = 595.28; // A4
    const pageHeight = 841.89;
    const maxWidth = pageWidth - margin * 2;

    let page = pdfDoc.addPage([pageWidth, pageHeight]);
    let y = pageHeight - margin;

    const paragraphs = text.split(/\r?\n/);
    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        y -= lineHeight;
        continue;
      }
      let line = "";
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        // Strip non-WinAnsi characters safely so pdf-lib standard font never throws
        const safeCandidate = candidate.replace(/[^\x20-\x7E]/g, " ");
        if (font.widthOfTextAtSize(safeCandidate, fontSize) > maxWidth && line) {
          if (y < margin + lineHeight) {
            page = pdfDoc.addPage([pageWidth, pageHeight]);
            y = pageHeight - margin;
          }
          page.drawText(line.replace(/[^\x20-\x7E]/g, " "), {
            x: margin,
            y,
            size: fontSize,
            font,
            color: rgb(0.1, 0.1, 0.1),
          });
          y -= lineHeight;
          line = word;
        } else {
          line = candidate;
        }
      }
      if (line) {
        if (y < margin + lineHeight) {
          page = pdfDoc.addPage([pageWidth, pageHeight]);
          y = pageHeight - margin;
        }
        page.drawText(line.replace(/[^\x20-\x7E]/g, " "), {
          x: margin,
          y,
          size: fontSize,
          font,
          color: rgb(0.1, 0.1, 0.1),
        });
        y -= lineHeight;
      }
    }

    const pdfBytes = await pdfDoc.save();
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "X-Page-Count": String(pdfDoc.getPageCount()),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "DOCX conversion failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
