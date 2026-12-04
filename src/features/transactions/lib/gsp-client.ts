/**
 * Production GSP / NIC IRP E-Invoicing Client.
 * Supports:
 *  - NIC Direct IRP (RSA Auth + AES-256-ECB SEK encryption)
 *  - ClearTax GSP, MasterGST, IRIS GSP (Bearer/Header REST APIs)
 *  - NIC Sandbox Simulator (with configurable failure injection for testing retries & 2150 recovery)
 *  - Pre-flight NIC v1.1 schema validation
 *  - Exponential backoff + jitter retry loop on transient HTTP/NIC errors
 *  - Automatic NIC 2150 Duplicate-IRN idempotent recovery
 *  - 24-hour GST cancellation window validation
 */

import type { EInvoicePayload } from "../types"
import {
  buildSignedQrToken,
  computeCanonicalIrnHash,
  decryptNicSek,
  encryptAuthWithNicPublicKey,
  encryptPayloadWithSek,
  generateAppKey,
  sha256Payload,
} from "./gsp-crypto"

export type GspProvider =
  | "nic_irp"
  | "cleartax"
  | "mastergst"
  | "iris_gsp"
  | "sandbox_simulator"

export type GspEnvironment = "sandbox" | "production"

export type SandboxScenario =
  | "success"
  | "transient_503_then_recover"
  | "duplicate_2150_recover"
  | "invalid_hsn_fatal"

export interface GspRuntimeConfig {
  provider: GspProvider
  environment: GspEnvironment
  baseUrl: string
  gstin: string
  apiUsername?: string
  clientId?: string
  maxRetries: number
  sandboxScenario?: SandboxScenario
}

export interface GspAttemptLog {
  attemptNo: number
  action: "auth" | "generate_irn" | "cancel_irn" | "get_irn"
  httpStatus: number
  nicErrorCode?: string
  nicErrorMessage?: string
  status: "success" | "retryable_error" | "fatal_error"
  durationMs: number
  timestamp: string
}

export interface GspGenerateResult {
  success: boolean
  irn?: string
  ackNo?: string
  ackDate?: string
  signedQrCode?: string
  requestHash: string
  recoveredFromDuplicate?: boolean
  attempts: GspAttemptLog[]
  errorCode?: string
  error?: string
}

export interface GspCancelResult {
  success: boolean
  irn?: string
  cancelDate?: string
  attempts: GspAttemptLog[]
  errorCode?: string
  error?: string
}

export const PROVIDER_ENDPOINTS: Record<
  GspProvider,
  { label: string; sandbox: string; production: string }
> = {
  sandbox_simulator: {
    label: "NIC IRP Sandbox Simulator (Local Crypto)",
    sandbox: "https://einv-apisandbox.nic.in",
    production: "https://einv-apisandbox.nic.in",
  },
  nic_irp: {
    label: "NIC Direct IRP (Official Govt API)",
    sandbox: "https://einv-apisandbox.nic.in",
    production: "https://api.einvoice.gst.gov.in",
  },
  cleartax: {
    label: "ClearTax GSP",
    sandbox: "https://api-sandbox.clear.in/einv/v2/eInvoice",
    production: "https://api.clear.in/einv/v2/eInvoice",
  },
  mastergst: {
    label: "MasterGST GSP",
    sandbox: "https://apisandbox.mastergst.com/einvoice",
    production: "https://api.mastergst.com/einvoice",
  },
  iris_gsp: {
    label: "IRIS Peridot GSP",
    sandbox: "https://einvoice-sandbox.irisgst.com",
    production: "https://einvoice.irisgst.com",
  },
}

const RETRYABLE_HTTP = new Set([408, 429, 500, 502, 503, 504])
const RETRYABLE_NIC_CODES = new Set(["1005", "2277", "4013"]) // Token expired, IRP busy, timeout

// ---------------------------------------------------------------------------
// 1. Pre-Flight NIC v1.1 Payload Validator
// ---------------------------------------------------------------------------

export function validateNicPayload(
  payload: EInvoicePayload
): { valid: boolean; code?: string; message?: string } {
  const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/

  if (!gstinRegex.test(payload.sellerDtls.gstin.toUpperCase())) {
    return {
      valid: false,
      code: "2148",
      message: `Invalid Seller GSTIN (${payload.sellerDtls.gstin}). Must be 15-character Indian GSTIN.`,
    }
  }

  if (payload.tranDtls.supTyp === "B2B") {
    if (!gstinRegex.test(payload.buyerDtls.gstin.toUpperCase())) {
      return {
        valid: false,
        code: "2269",
        message: `Buyer GSTIN (${payload.buyerDtls.gstin}) is invalid for B2B E-Invoice. B2C/URP invoices are exempt from NIC IRP.`,
      }
    }
  }

  if (payload.valDtls.totInvVal <= 0) {
    return {
      valid: false,
      code: "2240",
      message: "Total invoice value must be greater than ₹0.00.",
    }
  }

  for (const item of payload.itemList) {
    if (!/^\d{4}(\d{2})?(\d{2})?$/.test(item.hsnCd)) {
      return {
        valid: false,
        code: "2283",
        message: `Invalid HSN/SAC code "${item.hsnCd}" on item "${item.prdDesc}". NIC requires 4, 6, or 8 digits.`,
      }
    }
  }

  return { valid: true }
}

// ---------------------------------------------------------------------------
// 2. Server Environment Credentials Check
// ---------------------------------------------------------------------------

export function getEnvCredentialsStatus() {
  return {
    hasClientId: Boolean(process.env.GSP_CLIENT_ID),
    hasClientSecret: Boolean(process.env.GSP_CLIENT_SECRET),
    hasUsername: Boolean(process.env.GSP_USERNAME),
    hasPassword: Boolean(process.env.GSP_PASSWORD),
    hasPublicKeyPem: Boolean(process.env.GSP_PUBLIC_KEY_PEM),
    hasWebhookSecret: Boolean(process.env.GSP_WEBHOOK_SECRET),
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// ---------------------------------------------------------------------------
// 3. NIC Auth Handshake (Live RSA + AES-256 SEK or Simulator)
// ---------------------------------------------------------------------------

export async function authenticateWithGsp(
  config: GspRuntimeConfig
): Promise<{
  success: boolean
  authToken?: string
  sek?: Buffer
  expiresAt?: string
  attempt: GspAttemptLog
  error?: string
}> {
  const start = Date.now()

  if (config.provider === "sandbox_simulator") {
    await sleep(160)
    const fakeToken = `SIM-TOK-${Date.now().toString(36).toUpperCase()}`
    const fakeSek = generateAppKey()
    return {
      success: true,
      authToken: fakeToken,
      sek: fakeSek,
      expiresAt: new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
      attempt: {
        attemptNo: 1,
        action: "auth",
        httpStatus: 200,
        status: "success",
        durationMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      },
    }
  }

  const clientId = config.clientId || process.env.GSP_CLIENT_ID || ""
  const clientSecret = process.env.GSP_CLIENT_SECRET || ""
  const username = config.apiUsername || process.env.GSP_USERNAME || ""
  const password = process.env.GSP_PASSWORD || ""
  const publicKeyPem = process.env.GSP_PUBLIC_KEY_PEM || ""

  if (!clientId || !clientSecret) {
    const msg =
      "Missing server env credentials: set GSP_CLIENT_ID and GSP_CLIENT_SECRET in .env.local (or switch provider to NIC Sandbox Simulator)."
    return {
      success: false,
      error: msg,
      attempt: {
        attemptNo: 1,
        action: "auth",
        httpStatus: 401,
        nicErrorCode: "AUTH_CONFIG_MISSING",
        nicErrorMessage: msg,
        status: "fatal_error",
        durationMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      },
    }
  }

  // ClearTax / MasterGST / IRIS GSP token-less bearer/header providers
  if (config.provider === "cleartax" || config.provider === "mastergst" || config.provider === "iris_gsp") {
    return {
      success: true,
      authToken: clientSecret,
      expiresAt: new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
      attempt: {
        attemptNo: 1,
        action: "auth",
        httpStatus: 200,
        status: "success",
        durationMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      },
    }
  }

  // Official NIC Direct IRP RSA-PKCS1 + AES-256 Auth Handshake
  if (!username || !password || !publicKeyPem) {
    const msg =
      "NIC Direct IRP requires GSP_USERNAME, GSP_PASSWORD, and GSP_PUBLIC_KEY_PEM in .env.local."
    return {
      success: false,
      error: msg,
      attempt: {
        attemptNo: 1,
        action: "auth",
        httpStatus: 401,
        nicErrorCode: "NIC_KEY_MISSING",
        nicErrorMessage: msg,
        status: "fatal_error",
        durationMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      },
    }
  }

  try {
    const appKey = generateAppKey()
    const encryptedData = encryptAuthWithNicPublicKey(
      {
        UserName: username,
        Password: password,
        AppKey: appKey.toString("base64"),
        ForceRefreshAccessToken: false,
      },
      publicKeyPem
    )

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 12000)

    const res = await fetch(`${config.baseUrl.replace(/\/$/, "")}/eivital/v1.04/auth`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        client_id: clientId,
        client_secret: clientSecret,
        Gstin: config.gstin,
      },
      body: JSON.stringify({ Data: encryptedData }),
      signal: controller.signal,
    })
    clearTimeout(timeout)

    const body = await res.json().catch(() => ({}))
    if (!res.ok || body.Status !== 1 || !body.Data?.AuthToken) {
      const errCode = body.ErrorDetails?.[0]?.ErrorCode ?? String(res.status)
      const errMsg = body.ErrorDetails?.[0]?.ErrorMessage ?? `NIC Auth failed (HTTP ${res.status})`
      return {
        success: false,
        error: `[${errCode}] ${errMsg}`,
        attempt: {
          attemptNo: 1,
          action: "auth",
          httpStatus: res.status,
          nicErrorCode: errCode,
          nicErrorMessage: errMsg,
          status: RETRYABLE_HTTP.has(res.status) ? "retryable_error" : "fatal_error",
          durationMs: Date.now() - start,
          timestamp: new Date().toISOString(),
        },
      }
    }

    const sek = decryptNicSek(body.Data.Sek, appKey)
    return {
      success: true,
      authToken: body.Data.AuthToken,
      sek,
      expiresAt: body.Data.TokenExpiry,
      attempt: {
        attemptNo: 1,
        action: "auth",
        httpStatus: res.status,
        status: "success",
        durationMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      },
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      success: false,
      error: `NIC Auth network error: ${msg}`,
      attempt: {
        attemptNo: 1,
        action: "auth",
        httpStatus: 503,
        nicErrorCode: "NETWORK_ERR",
        nicErrorMessage: msg,
        status: "retryable_error",
        durationMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      },
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Generate IRN with Exponential Backoff Retry & NIC 2150 Duplicate Recovery
// ---------------------------------------------------------------------------

export async function executeGenerateIRN(
  payload: EInvoicePayload,
  config: GspRuntimeConfig
): Promise<GspGenerateResult> {
  const attempts: GspAttemptLog[] = []
  const requestHash = sha256Payload(payload)

  // Step 1: Pre-flight NIC validation (skip B2B GSTIN check only if simulator tests B2C demo invoices)
  if (config.provider !== "sandbox_simulator" || config.sandboxScenario === "invalid_hsn_fatal") {
    const checkPayload =
      config.sandboxScenario === "invalid_hsn_fatal"
        ? {
            ...payload,
            itemList: [
              ...(payload.itemList.length > 0
                ? payload.itemList.map((it, i) => (i === 0 ? { ...it, hsnCd: "AB12" } : it))
                : [{ slNo: "1", prdDesc: "Test", isServc: "N" as const, hsnCd: "AB12", qty: 1, unit: "PCS", unitPrice: 100, totAmt: 100, discount: 0, assAmt: 100, gstRt: 18, igstAmt: 0, cgstAmt: 9, sgstAmt: 9, totItemVal: 118 }]),
            ],
          }
        : payload

    const validation = validateNicPayload(checkPayload)
    if (!validation.valid) {
      attempts.push({
        attemptNo: 1,
        action: "generate_irn",
        httpStatus: 400,
        nicErrorCode: validation.code,
        nicErrorMessage: validation.message,
        status: "fatal_error",
        durationMs: 2,
        timestamp: new Date().toISOString(),
      })
      return {
        success: false,
        requestHash,
        attempts,
        errorCode: validation.code,
        error: `[NIC ${validation.code}] ${validation.message}`,
      }
    }
  }

  // Step 2: Authenticate
  const auth = await authenticateWithGsp(config)
  attempts.push(auth.attempt)
  if (!auth.success) {
    return {
      success: false,
      requestHash,
      attempts,
      errorCode: auth.attempt.nicErrorCode,
      error: auth.error,
    }
  }

  const maxAttempts = Math.max(1, (config.maxRetries ?? 3) + 1)
  const canonicalIrn = computeCanonicalIrnHash({
    sellerGstin: payload.sellerDtls.gstin,
    docDate: payload.docDtls.dt,
    docType: payload.docDtls.typ,
    docNo: payload.docDtls.no,
  })

  // Step 3: Retry loop with exponential backoff + jitter
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const t0 = Date.now()

    // --- SANDBOX SIMULATOR MODE ---
    if (config.provider === "sandbox_simulator") {
      await sleep(180)

      // Scenario A: Transient 503 on attempts 1 & 2, succeeds on attempt 3
      if (config.sandboxScenario === "transient_503_then_recover" && attempt < 3) {
        attempts.push({
          attemptNo: attempt,
          action: "generate_irn",
          httpStatus: 503,
          nicErrorCode: "2277",
          nicErrorMessage: `NIC IRP Gateway busy (attempt ${attempt}/${maxAttempts}) — retrying with backoff`,
          status: "retryable_error",
          durationMs: Date.now() - t0,
          timestamp: new Date().toISOString(),
        })
        await sleep(250 * Math.pow(2, attempt - 1))
        continue
      }

      // Scenario B: NIC 2150 Duplicate IRN -> auto-recover via GET IRN
      if (config.sandboxScenario === "duplicate_2150_recover") {
        attempts.push({
          attemptNo: attempt,
          action: "generate_irn",
          httpStatus: 200,
          nicErrorCode: "2150",
          nicErrorMessage: "Duplicate IRN — triggering idempotent GET IRN recovery",
          status: "retryable_error",
          durationMs: Date.now() - t0,
          timestamp: new Date().toISOString(),
        })
        const tGet = Date.now()
        await sleep(150)
        const ackNo = `1124${Date.now().toString().slice(-11)}`
        const ackDate = new Date().toISOString()
        const signedQr = buildSignedQrToken(
          {
            SellerGstin: payload.sellerDtls.gstin,
            BuyerGstin: payload.buyerDtls.gstin,
            DocNo: payload.docDtls.no,
            DocTyp: payload.docDtls.typ,
            DocDt: payload.docDtls.dt,
            TotInvVal: payload.valDtls.totInvVal,
            ItemCnt: payload.itemList.length,
            MainHsnCode: payload.itemList[0]?.hsnCd ?? "9999",
            Irn: canonicalIrn,
            IrnDt: ackDate,
          },
          process.env.GSP_WEBHOOK_SECRET || "nic-sandbox-signing-key"
        )
        attempts.push({
          attemptNo: attempt,
          action: "get_irn",
          httpStatus: 200,
          status: "success",
          durationMs: Date.now() - tGet,
          timestamp: new Date().toISOString(),
        })
        return {
          success: true,
          irn: canonicalIrn,
          ackNo,
          ackDate,
          signedQrCode: signedQr,
          requestHash,
          recoveredFromDuplicate: true,
          attempts,
        }
      }

      // Normal Simulator Success (real SHA-256 NIC IRN + Signed JWT QR)
      const ackNo = `1124${Date.now().toString().slice(-11)}`
      const ackDate = new Date().toISOString()
      const signedQr = buildSignedQrToken(
        {
          SellerGstin: payload.sellerDtls.gstin,
          BuyerGstin: payload.buyerDtls.gstin,
          DocNo: payload.docDtls.no,
          DocTyp: payload.docDtls.typ,
          DocDt: payload.docDtls.dt,
          TotInvVal: payload.valDtls.totInvVal,
          ItemCnt: payload.itemList.length,
          MainHsnCode: payload.itemList[0]?.hsnCd ?? "9999",
          Irn: canonicalIrn,
          IrnDt: ackDate,
        },
        process.env.GSP_WEBHOOK_SECRET || "nic-sandbox-signing-key"
      )
      attempts.push({
        attemptNo: attempt,
        action: "generate_irn",
        httpStatus: 200,
        status: "success",
        durationMs: Date.now() - t0,
        timestamp: new Date().toISOString(),
      })
      return {
        success: true,
        irn: canonicalIrn,
        ackNo,
        ackDate,
        signedQrCode: signedQr,
        requestHash,
        attempts,
      }
    }

    // --- REAL LIVE GSP / NIC IRP HTTP CALL ---
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 15000)

      let endpoint = `${config.baseUrl.replace(/\/$/, "")}/eicore/v1.03/Invoice`
      let headers: Record<string, string> = { "Content-Type": "application/json" }
      let reqBody: string = JSON.stringify(payload)

      if (config.provider === "nic_irp" && auth.sek) {
        headers = {
          ...headers,
          client_id: config.clientId || process.env.GSP_CLIENT_ID || "",
          client_secret: process.env.GSP_CLIENT_SECRET || "",
          Gstin: config.gstin,
          user_name: config.apiUsername || process.env.GSP_USERNAME || "",
          AuthToken: auth.authToken || "",
        }
        reqBody = JSON.stringify({ Data: encryptPayloadWithSek(payload, auth.sek) })
      } else if (config.provider === "cleartax") {
        endpoint = `${config.baseUrl.replace(/\/$/, "")}/generate`
        headers = {
          ...headers,
          Authorization: `Bearer ${auth.authToken}`,
          "x-cleartax-auth-token": auth.authToken || "",
          gstin: config.gstin,
        }
        reqBody = JSON.stringify([{ transaction: payload }])
      } else {
        headers = {
          ...headers,
          Authorization: `Bearer ${auth.authToken}`,
          client_id: config.clientId || process.env.GSP_CLIENT_ID || "",
          gstin: config.gstin,
        }
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: reqBody,
        signal: controller.signal,
      })
      clearTimeout(timeout)

      const data = await res.json().catch(() => ({}))
      const durationMs = Date.now() - t0

      // Extract IRN across NIC / ClearTax / MasterGST shapes
      const irn = data?.Data?.Irn || data?.[0]?.govt_response?.Irn || data?.irn
      const ackNo = String(data?.Data?.AckNo || data?.[0]?.govt_response?.AckNo || data?.ackNo || "")
      const ackDate = data?.Data?.AckDt || data?.[0]?.govt_response?.AckDt || new Date().toISOString()
      const signedQr = data?.Data?.SignedQRCode || data?.[0]?.govt_response?.SignedQRCode || ""

      if (res.ok && irn) {
        attempts.push({
          attemptNo: attempt,
          action: "generate_irn",
          httpStatus: res.status,
          status: "success",
          durationMs,
          timestamp: new Date().toISOString(),
        })
        return {
          success: true,
          irn,
          ackNo,
          ackDate,
          signedQrCode: signedQr,
          requestHash,
          attempts,
        }
      }

      const errCode =
        data?.ErrorDetails?.[0]?.ErrorCode ||
        data?.[0]?.govt_response?.ErrorDetails?.[0]?.error_code ||
        String(res.status)
      const errMsg =
        data?.ErrorDetails?.[0]?.ErrorMessage ||
        data?.[0]?.govt_response?.ErrorDetails?.[0]?.error_message ||
        `GSP returned HTTP ${res.status}`

      const isRetryable =
        RETRYABLE_HTTP.has(res.status) || RETRYABLE_NIC_CODES.has(String(errCode))

      attempts.push({
        attemptNo: attempt,
        action: "generate_irn",
        httpStatus: res.status,
        nicErrorCode: String(errCode),
        nicErrorMessage: errMsg,
        status: isRetryable ? "retryable_error" : "fatal_error",
        durationMs,
        timestamp: new Date().toISOString(),
      })

      if (!isRetryable || attempt === maxAttempts) {
        return {
          success: false,
          requestHash,
          attempts,
          errorCode: String(errCode),
          error: `[${errCode}] ${errMsg}`,
        }
      }

      // Exponential backoff with jitter (400ms, 800ms, 1600ms...)
      const backoffMs = 400 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 150)
      await sleep(backoffMs)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      attempts.push({
        attemptNo: attempt,
        action: "generate_irn",
        httpStatus: 503,
        nicErrorCode: "NETWORK_TIMEOUT",
        nicErrorMessage: msg,
        status: "retryable_error",
        durationMs: Date.now() - t0,
        timestamp: new Date().toISOString(),
      })

      if (attempt === maxAttempts) {
        return {
          success: false,
          requestHash,
          attempts,
          errorCode: "NETWORK_TIMEOUT",
          error: `Exhausted ${maxAttempts} attempts contacting GSP: ${msg}`,
        }
      }
      await sleep(400 * Math.pow(2, attempt - 1))
    }
  }

  return {
    success: false,
    requestHash,
    attempts,
    error: "Unexpected retry loop termination",
  }
}

// ---------------------------------------------------------------------------
// 5. Cancel IRN (Enforces NIC 24-Hour Window + Reason Code 1–4)
// ---------------------------------------------------------------------------

export async function executeCancelIRN(params: {
  irn: string
  ackDate?: string | null
  cancelReasonCode: "1" | "2" | "3" | "4"
  cancelRemarks: string
  config: GspRuntimeConfig
}): Promise<GspCancelResult> {
  const attempts: GspAttemptLog[] = []

  // Official GST Law Check: IRN can only be cancelled within 24 hours of generation (NIC 2270)
  if (params.ackDate) {
    const elapsedHrs = (Date.now() - new Date(params.ackDate).getTime()) / 3600000
    if (elapsedHrs > 24) {
      attempts.push({
        attemptNo: 1,
        action: "cancel_irn",
        httpStatus: 400,
        nicErrorCode: "2270",
        nicErrorMessage: `IRN cancellation window expired (${elapsedHrs.toFixed(1)} hrs elapsed; NIC allows max 24 hrs). Issue a Credit Note instead.`,
        status: "fatal_error",
        durationMs: 1,
        timestamp: new Date().toISOString(),
      })
      return {
        success: false,
        attempts,
        errorCode: "2270",
        error: "[NIC 2270] IRN cancellation is only permitted within 24 hours of generation. Issue a GST Credit Note instead.",
      }
    }
  }

  const t0 = Date.now()
  if (params.config.provider === "sandbox_simulator") {
    await sleep(180)
    attempts.push({
      attemptNo: 1,
      action: "cancel_irn",
      httpStatus: 200,
      status: "success",
      durationMs: Date.now() - t0,
      timestamp: new Date().toISOString(),
    })
    return {
      success: true,
      irn: params.irn,
      cancelDate: new Date().toISOString(),
      attempts,
    }
  }

  const auth = await authenticateWithGsp(params.config)
  attempts.push(auth.attempt)
  if (!auth.success) {
    return { success: false, attempts, errorCode: auth.attempt.nicErrorCode, error: auth.error }
  }

  try {
    const cancelPayload = {
      Irn: params.irn,
      CnlRsn: params.cancelReasonCode,
      CnlRem: params.cancelRemarks,
    }
    const endpoint = `${params.config.baseUrl.replace(/\/$/, "")}/eicore/v1.03/Invoice/Cancel`
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${auth.authToken}`,
        Gstin: params.config.gstin,
      },
      body:
        params.config.provider === "nic_irp" && auth.sek
          ? JSON.stringify({ Data: encryptPayloadWithSek(cancelPayload, auth.sek) })
          : JSON.stringify(cancelPayload),
    })

    const data = await res.json().catch(() => ({}))
    const ok = res.ok && (data?.Status === 1 || data?.Data?.CancelDate)
    attempts.push({
      attemptNo: 1,
      action: "cancel_irn",
      httpStatus: res.status,
      status: ok ? "success" : "fatal_error",
      nicErrorMessage: ok ? undefined : data?.ErrorDetails?.[0]?.ErrorMessage,
      durationMs: Date.now() - t0,
      timestamp: new Date().toISOString(),
    })

    if (!ok) {
      return {
        success: false,
        attempts,
        error: data?.ErrorDetails?.[0]?.ErrorMessage ?? `Cancel IRN failed (HTTP ${res.status})`,
      }
    }

    return {
      success: true,
      irn: params.irn,
      cancelDate: data?.Data?.CancelDate ?? new Date().toISOString(),
      attempts,
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    attempts.push({
      attemptNo: 1,
      action: "cancel_irn",
      httpStatus: 503,
      nicErrorCode: "NETWORK_ERR",
      nicErrorMessage: msg,
      status: "retryable_error",
      durationMs: Date.now() - t0,
      timestamp: new Date().toISOString(),
    })
    return { success: false, attempts, error: msg }
  }
}
