import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";

function makeMinimalPdf() {
  return Buffer.from(
    "%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n" +
      "2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n" +
      "3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>endobj\n" +
      "xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n" +
      "trailer<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n"
  );
}

async function login(email, password) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const cookie = res.headers.get("set-cookie");
  assert.ok(cookie, "Expected session cookie");
  return cookie.split(";")[0];
}

async function run() {
  console.log("1. Testing QR Shop Routing & Portal HTML...");
  const shopRes = await fetch(`${BASE}/api/shops/sharma-xerox`);
  assert.equal(shopRes.status, 200);
  const shopJson = await shopRes.json();
  assert.equal(shopJson.shop.slug, "sharma-xerox");
  assert.ok(shopJson.printers.length >= 1);

  const portalHtml = await fetch(`${BASE}/shop/sharma-xerox`);
  assert.equal(portalHtml.status, 200);

  console.log("2. Testing Invalid File Magic Bytes Rejection...");
  const badFd = new FormData();
  badFd.append("shopSlug", "sharma-xerox");
  badFd.append("consentAccepted", "true");
  badFd.append("file", new Blob([Buffer.from("NOT_A_PDF_EXE")], { type: "application/pdf" }), "bad.pdf");
  const badRes = await fetch(`${BASE}/api/orders`, { method: "POST", body: badFd });
  assert.equal(badRes.status, 400);

  console.log("3. Testing Valid PDF Upload, Server Pricing & Signed Preview URL...");
  const pdfBuf = makeMinimalPdf();
  const fd = new FormData();
  fd.append("shopSlug", "sharma-xerox");
  fd.append("consentAccepted", "true");
  fd.append("printConfig", JSON.stringify({ paperSize: "A4", colorMode: "bw", duplexMode: "single", copies: 2 }));
  fd.append("file", new Blob([pdfBuf], { type: "application/pdf" }), "doc.pdf");
  const ordRes = await fetch(`${BASE}/api/orders`, { method: "POST", body: fd });
  assert.equal(ordRes.status, 201);
  const ordData = await ordRes.json();
  assert.equal(ordData.order.amountPaise, 400); // 1 page * 2 copies * 200 paise
  const dlRes = await fetch(`${BASE}${ordData.file.previewUrl}`);
  assert.equal(dlRes.status, 200);

  console.log("4. Testing Razorpay Test-Mode Order Creation & Signature Verification...");
  const payInit = await fetch(`${BASE}/api/payments/razorpay/create-order`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: ordData.order.id,
      customerSessionToken: ordData.customerSessionToken,
      method: "razorpay_upi",
    }),
  });
  assert.equal(payInit.status, 200);
  const payInitJson = await payInit.json();

  const payVerify = await fetch(`${BASE}/api/payments/razorpay/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: ordData.order.id,
      customerSessionToken: ordData.customerSessionToken,
      razorpay_order_id: payInitJson.razorpayOrderId,
      simulateOutcome: "success",
    }),
  });
  assert.equal(payVerify.status, 200);
  const payVerifyJson = await payVerify.json();
  assert.equal(payVerifyJson.order.status, "QUEUED");

  console.log("5. Testing Webhook Signature Verification & Replay Protection...");
  const webhookSecret = process.env.SCAN2PRINT_SIGNING_SECRET || "dev-only-change-this-signing-secret-32chars";
  const whBody = JSON.stringify({
    id: "evt_test_replay_1",
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: "pay_wh_1",
          order_id: payInitJson.razorpayOrderId,
          notes: { scan2print_order_id: ordData.order.id },
        },
      },
    },
  });
  const badWh = await fetch(`${BASE}/api/payments/razorpay/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-razorpay-signature": "0000" },
    body: whBody,
  });
  assert.equal(badWh.status, 401);

  const goodSig = crypto.createHmac("sha256", webhookSecret).update(whBody).digest("hex");
  const goodWh = await fetch(`${BASE}/api/payments/razorpay/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-razorpay-signature": goodSig },
    body: whBody,
  });
  assert.equal(goodWh.status, 200);
  const goodWhJson = await goodWh.json();
  assert.equal(goodWhJson.alreadyProcessed, true);

  console.log("6. Testing Multi-Shop Tenant Isolation & Super Admin Document Restriction...");
  const campusCookie = await login("campus@scan2print.dev", "DemoShop123!");
  const crossAccess = await fetch(`${BASE}/api/shop/orders/${ordData.order.id}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: campusCookie },
    body: JSON.stringify({ action: "mark_completed" }),
  });
  assert.equal(crossAccess.status, 404);

  const adminCookie = await login("admin@scan2print.dev", "DemoAdmin123!");
  const adminOrderView = await fetch(`${BASE}/api/orders/${ordData.order.id}`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(adminOrderView.status, 200);
  const adminOrderJson = await adminOrderView.json();
  assert.equal(adminOrderJson.files.length, 0, "Super Admin must not receive customer document download URLs");

  console.log("7. Testing Agent Pairing, Atomic Claim & Automatic DB + Storage Purge on COMPLETED...");
  const sharmaCookie = await login("sharma@scan2print.dev", "DemoShop123!");
  const pairCodeRes = await fetch(`${BASE}/api/shop/agent/pair-code`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: sharmaCookie },
    body: JSON.stringify({ deviceName: "E2E-Test-Agent" }),
  });
  assert.equal(pairCodeRes.status, 200);
  const { pairingCode } = await pairCodeRes.json();

  const pairRes = await fetch(`${BASE}/api/agent/pair`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pairingCode, deviceName: "E2E-Agent", machineFingerprint: "e2e-fp-1" }),
  });
  assert.equal(pairRes.status, 200);
  const { deviceId, deviceToken } = await pairRes.json();

  const claimRes = await fetch(`${BASE}/api/agent/jobs/claim`, {
    method: "POST",
    headers: { "x-agent-device-id": deviceId, "x-agent-token": deviceToken },
  });
  assert.equal(claimRes.status, 200);
  const { job } = await claimRes.json();
  assert.equal(job.orderId, ordData.order.id);

  // Second claim must return null (atomic lock prevents duplicate print)
  const claim2Res = await fetch(`${BASE}/api/agent/jobs/claim`, {
    method: "POST",
    headers: { "x-agent-device-id": deviceId, "x-agent-token": deviceToken },
  });
  const claim2Json = await claim2Res.json();
  assert.equal(claim2Json.job, null);

  // Complete job -> must purge storage AND DB order_files!
  const completeRes = await fetch(`${BASE}/api/agent/jobs/${job.jobId}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-agent-device-id": deviceId, "x-agent-token": deviceToken },
    body: JSON.stringify({ leaseToken: job.leaseToken, status: "COMPLETED", spoolerJobId: "SIM-E2E" }),
  });
  assert.equal(completeRes.status, 200);
  const completeJson = await completeRes.json();
  assert.equal(completeJson.orderStatus, "COMPLETED");
  assert.ok(completeJson.filesPurgedAt, "filesPurgedAt must be set immediately on COMPLETED");

  // Verify signed URL now returns 404 (purged from DB & storage)
  const dlAfterPurge = await fetch(`${BASE}${ordData.file.previewUrl}`);
  assert.equal(dlAfterPurge.status, 404);

  // Verify DB order_files has 0 rows for this order
  const dbPath = path.join(process.cwd(), "web", ".local-data", "db.json");
  const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
  const remainingFiles = db.orderFiles.filter((f) => f.orderId === ordData.order.id);
  assert.equal(remainingFiles.length, 0, "orderFiles must be empty in DB after COMPLETED");

  console.log("8. Testing Super Admin Shop Suspension & Entitlement Enforcement...");
  const suspendRes = await fetch(`${BASE}/api/admin/shops/shop-campus`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: adminCookie },
    body: JSON.stringify({ status: "suspended" }),
  });
  assert.equal(suspendRes.status, 200);

  const suspendedFd = new FormData();
  suspendedFd.append("shopSlug", "campus-print-hub");
  suspendedFd.append("consentAccepted", "true");
  suspendedFd.append("file", new Blob([pdfBuf], { type: "application/pdf" }), "doc.pdf");
  const suspOrdRes = await fetch(`${BASE}/api/orders`, { method: "POST", body: suspendedFd });
  assert.equal(suspOrdRes.status, 400);

  // Restore campus-print-hub back to active
  await fetch(`${BASE}/api/admin/shops/shop-campus`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: adminCookie },
    body: JSON.stringify({ status: "active" }),
  });

  console.log("ALL E2E TESTS PASSED!");
}

run().catch((err) => {
  console.error("E2E TEST FAILED:", err);
  process.exit(1);
});
