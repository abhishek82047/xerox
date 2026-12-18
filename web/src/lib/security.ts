import crypto from "crypto";

const SIGNING_SECRET =
  process.env.SCAN2PRINT_SIGNING_SECRET || "dev-only-change-this-signing-secret-32chars";

export function sha256Hex(input: Buffer | string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function hmacSha256Hex(payload: string, secret: string = SIGNING_SECRET): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, "hex");
    const bb = Buffer.from(b, "hex");
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

export interface SignedTokenPayload {
  sub: string;
  purpose: "download" | "session" | "customer_order";
  shopId?: string;
  role?: string;
  exp: number;
}

export function signToken(payload: Omit<SignedTokenPayload, "exp">, ttlSeconds: number): string {
  const full: SignedTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(full)).toString("base64url");
  const sig = hmacSha256Hex(encoded);
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string, expectedPurpose?: SignedTokenPayload["purpose"]): SignedTokenPayload | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expectedSig = hmacSha256Hex(encoded);
  if (!safeEqualHex(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SignedTokenPayload;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (expectedPurpose && parsed.purpose !== expectedPurpose) return null;
    return parsed;
  } catch {
    return null;
  }
}

// Sliding window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number = 60, windowMs: number = 60_000): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return { allowed: false, remaining: 0 };
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return { allowed: true, remaining: maxRequests - timestamps.length };
}

export interface FileValidationResult {
  valid: boolean;
  reason?: string;
  detectedMime?: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
}

/**
 * Validates file magic bytes and performs basic malware/active-content screening.
 */
export function validateUploadedFile(buf: Buffer, declaredMime: string, maxBytes: number): FileValidationResult {
  if (buf.length === 0) {
    return { valid: false, reason: "Empty file" };
  }
  if (buf.length > maxBytes) {
    return { valid: false, reason: `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)` };
  }

  const head = buf.subarray(0, 12);

  // PDF: %PDF-
  if (head.subarray(0, 5).toString("ascii") === "%PDF-") {
    if (declaredMime && declaredMime !== "application/pdf") {
      return { valid: false, reason: "MIME mismatch with PDF header" };
    }
    const textSample = buf.subarray(0, Math.min(buf.length, 250_000)).toString("latin1");
    if (/\/Launch\b|\/RichMedia\b/i.test(textSample)) {
      return { valid: false, reason: "PDF blocked by security scanner (unsafe action tag)" };
    }
    return { valid: true, detectedMime: "application/pdf" };
  }

  // JPEG: FF D8 FF
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return { valid: true, detectedMime: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
    return { valid: true, detectedMime: "image/png" };
  }

  // WEBP: RIFF....WEBP
  if (head.subarray(0, 4).toString("ascii") === "RIFF" && head.subarray(8, 12).toString("ascii") === "WEBP") {
    return { valid: true, detectedMime: "image/webp" };
  }

  return { valid: false, reason: "Unsupported or corrupted file format. Allowed: PDF, JPG, PNG, WEBP." };
}
