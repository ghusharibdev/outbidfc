/**
 * Paddle Billing v2 Webhook Signature Verification (Web Crypto API)
 * Format: Paddle-Signature: ts=<unix_seconds>;h1=<hex_hmac_sha256>
 * Signed payload: `${ts}:${rawBody}`
 */
const DEFAULT_TOLERANCE_SEC = 300; // 5 minutes

function parseSignatureHeader(header: string): { ts: string; signatures: string[] } | null {
  const parts = header.split(';').map((p) => p.trim()).filter(Boolean);
  let ts = '';
  const signatures: string[] = [];
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key === 'ts') ts = val;
    else if (key === 'h1' && /^[0-9a-f]{64}$/i.test(val)) signatures.push(val.toLowerCase());
  }
  if (!ts || !/^\d+$/.test(ts) || signatures.length === 0) return null;
  return { ts, signatures };
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function bytesToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function verifyPaddleSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
  toleranceSec = DEFAULT_TOLERANCE_SEC,
): Promise<{ valid: boolean; reason?: string }> {
  if (!secret) return { valid: false, reason: 'missing_secret' };
  if (!signatureHeader) return { valid: false, reason: 'missing_header' };

  const parsed = parseSignatureHeader(signatureHeader);
  if (!parsed) return { valid: false, reason: 'malformed_header' };

  const tsNum = Number(parsed.ts);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > toleranceSec) {
    return { valid: false, reason: 'timestamp_out_of_range' };
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signedBuf = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${parsed.ts}:${rawBody}`),
  );
  const expectedHex = bytesToHex(signedBuf);
  const matched = parsed.signatures.some((sig) => timingSafeHexEqual(sig, expectedHex));
  return matched ? { valid: true } : { valid: false, reason: 'signature_mismatch' };
}
