import { NextRequest, NextResponse } from "next/server";
import { backendStore } from "@/lib/backend/store";
import { verifyToken } from "@/lib/security";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  const { fileId } = await context.params;
  const token = req.nextUrl.searchParams.get("token") || "";
  const payload = verifyToken(token, "download");
  if (!payload || payload.sub !== fileId) {
    return NextResponse.json({ error: "Invalid or expired download URL" }, { status: 403 });
  }

  // Locate file across orders in store
  const orders = payload.shopId ? await backendStore.listShopOrders(payload.shopId) : [];
  let targetFile = null;
  for (const ord of orders) {
    const found = (await backendStore.getOrderFiles(ord.id)).find((f) => f.id === fileId);
    if (found) {
      targetFile = found;
      break;
    }
  }
  if (!targetFile) {
    return NextResponse.json({ error: "Document has already been purged or does not exist" }, { status: 404 });
  }

  const buf = await backendStore.readPrivateFile(targetFile.storagePath);
  if (!buf) {
    return NextResponse.json({ error: "Document file not found in storage" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": targetFile.fileType,
      "Content-Length": String(buf.length),
      "Content-Disposition": `inline; filename="document-${fileId.slice(0, 8)}"`,
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
