/**
 * Server-Only Cryptographic Utilities for NIC IRP / GSP E-Invoicing.
 * Implements:
 *  - Official NIC Canonical IRN SHA-256 Hash: SHA256(SellerGstin + FinYear + DocType + DocNo)
 *  - 32-byte AES-256 AppKey generation
 *  - RSA-PKCS1-v1_5 public-key encryption for NIC Auth handshake
 *  - AES-256-ECB Session Encryption Key (SEK) decrypt & E-Invoice payload encryption
 *  - HMAC-SHA256 webhook signature generation & timing-safe verification
 */

import crypto from "node:crypto"

/**
 * Computes Indian Financial Year string (e.g. "2024-25") from DD/MM/YYYY or YYYY-MM-DD.
 */
export function getIndianFinYear(dateStr: string): string {
  let year: number
  let month: number
  if (dateStr.includes("/")) {
    const [, mm, yyyy] = dateStr.split("/").map(Number)
    month = mm
    year = yyyy
  } else {
    const d = new Date(dateStr)
    year = d.getFullYear()
    month = d.getMonth() + 1
  }
  const startYear = month >= 4 ? year : year - 1
  const endShort = String((startYear + 1) % 100).padStart(2, "0")
  return `${startYear}-${endShort}`
}

/**
 * Official NIC IRP v1.03 canonical 64-char hex IRN hash formula:
 * SHA-256(SellerGstin + FinancialYear + DocType + DocNo)
 */
export function computeCanonicalIrnHash(params: {
  sellerGstin: string
  docDate: string
  docType: "INV" | "CRN" | "DBN"
  docNo: string
}): string {
  const fy = getIndianFinYear(params.docDate)
  const canonical = `${params.sellerGstin.trim().toUpperCase()}${fy}${params.docType}${params.docNo.trim()}`
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex")
}

/**
 * Computes deterministic SHA-256 digest of a JSON payload for idempotency & audit logs.
 */
export function sha256Payload(payload: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex")
}

/**
 * Generates a random 32-byte (256-bit) AppKey for NIC IRP Auth handshake.
 */
export function generateAppKey(): Buffer {
  return crypto.randomBytes(32)
}

/**
 * Encrypts the NIC Auth JSON payload using NIC's RSA Public Key (PKCS1 v1.5).
 */
export function encryptAuthWithNicPublicKey(
  authPayload: {
    UserName: string
    Password: string
    AppKey: string
    ForceRefreshAccessToken: boolean
  },
  publicKeyPem: string
): string {
  const base64Json = Buffer.from(JSON.stringify(authPayload), "utf8").toString("base64")
  const encrypted = crypto.publicEncrypt(
    {
      key: publicKeyPem,
      padding: crypto.constants.RSA_PKCS1_PADDING,
    },
    Buffer.from(base64Json, "utf8")
  )
  return encrypted.toString("base64")
}

/**
 * Decrypts NIC's AES-256-ECB encrypted SEK (Session Encryption Key) using our 32-byte AppKey.
 */
export function decryptNicSek(encryptedSekBase64: string, appKey: Buffer): Buffer {
  const decipher = crypto.createDecipheriv("aes-256-ecb", appKey, null)
  decipher.setAutoPadding(true)
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedSekBase64, "base64")),
    decipher.final(),
  ])
}

/**
 * Encrypts an E-Invoice JSON payload with the decrypted 32-byte SEK using AES-256-ECB (NIC spec).
 */
export function encryptPayloadWithSek(payload: unknown, sek: Buffer): string {
  const cipher = crypto.createCipheriv("aes-256-ecb", sek, null)
  cipher.setAutoPadding(true)
  const encrypted = Buffer.concat([
    cipher.update(Buffer.from(JSON.stringify(payload), "utf8")),
    cipher.final(),
  ])
  return encrypted.toString("base64")
}

/**
 * Generates an HMAC-SHA256 signature for GSP webhook verification.
 */
export function signWebhookHmac(rawBody: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")
}

/**
 * Timing-safe verification of incoming GSP webhook HMAC-SHA256 signatures.
 */
export function verifyWebhookHmac(
  rawBody: string,
  receivedSignature: string | null,
  secret: string
): boolean {
  if (!receivedSignature || !secret) return false
  const cleanSig = receivedSignature.replace(/^sha256=/i, "").trim()
  const expected = signWebhookHmac(rawBody, secret)
  const a = Buffer.from(cleanSig, "utf8")
  const b = Buffer.from(expected, "utf8")
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

/**
 * Builds a signed JWT-like QR string matching NIC IRP SignedQRCode structure
 * (for sandbox simulator testing & offline QR rendering).
 */
export function buildSignedQrToken(claims: {
  SellerGstin: string
  BuyerGstin: string
  DocNo: string
  DocTyp: string
  DocDt: string
  TotInvVal: number
  ItemCnt: number
  MainHsnCode: string
  Irn: string
  IrnDt: string
}, signingSecret: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")
  const body = Buffer.from(JSON.stringify({ data: JSON.stringify(claims) })).toString("base64url")
  const sig = crypto
    .createHmac("sha256", signingSecret)
    .update(`${header}.${body}`)
    .digest("base64url")
  return `${header}.${body}.${sig}`
}
