import crypto from "crypto";

const TOKEN_VERSION = "v1";
const DEFAULT_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

export interface TrustedDevicePayload {
  uid: string;
  phone: string; // E.164 format, e.g. +919876543210
  jti: string;
  iat: number;
  exp: number;
}

function getEncryptionKey(): Buffer {
  const secret = process.env.DEVICE_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 8) {
    throw new Error("Trusted device encryption secret is not configured.");
  }
  return crypto.createHash("sha256").update(secret).digest();
}

export function normalizePhoneE164(raw: string): string {
  const trimmed = String(raw || "").trim();
  let digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  if (trimmed.startsWith("+") && digits.length >= 10) {
    return `+${digits}`;
  }
  return digits ? `+${digits}` : "";
}

export function encryptDeviceToken(
  uid: string,
  phone: string,
  ttlMs: number = DEFAULT_TTL_MS
): { token: string; payload: TrustedDevicePayload } {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const now = Date.now();
  const payload: TrustedDevicePayload = {
    uid,
    phone: normalizePhoneE164(phone),
    jti: crypto.randomBytes(16).toString("hex"),
    iat: now,
    exp: now + ttlMs,
  };

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const token = [
    TOKEN_VERSION,
    iv.toString("base64url"),
    authTag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");

  return { token, payload };
}

export function decryptDeviceToken(token: string): TrustedDevicePayload | null {
  try {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 4 || parts[0] !== TOKEN_VERSION) return null;

    const [, ivB64, tagB64, dataB64] = parts;
    const key = getEncryptionKey();
    const iv = Buffer.from(ivB64, "base64url");
    const authTag = Buffer.from(tagB64, "base64url");
    const ciphertext = Buffer.from(dataB64, "base64url");

    if (iv.length !== 12 || authTag.length !== 16) return null;

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString("utf8")) as TrustedDevicePayload;

    if (!parsed.uid || !parsed.phone || !parsed.jti || !parsed.exp) {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
