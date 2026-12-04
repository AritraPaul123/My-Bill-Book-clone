"use server"

import { createClient } from "@/lib/supabase/server"
import type { EInvoicePayload } from "../types"
import { updateEInvoiceStatusAction } from "./sales"
import {
  authenticateWithGsp,
  executeCancelIRN,
  executeGenerateIRN,
  getEnvCredentialsStatus,
  type GspAttemptLog,
  type GspRuntimeConfig,
} from "../lib/gsp-client"

function isUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
}

async function persistApiLogs(
  orgId: string,
  invoiceId: string,
  invoiceNo: string,
  config: GspRuntimeConfig,
  attempts: GspAttemptLog[],
  requestHash?: string
) {
  if (!isUuid(orgId)) return
  try {
    const supabase = await createClient()
    await supabase.from("einvoice_api_logs").insert(
      attempts.map((a) => ({
        org_id: orgId,
        invoice_id: isUuid(invoiceId) ? invoiceId : null,
        invoice_no: invoiceNo,
        action: a.action,
        provider: config.provider,
        environment: config.environment,
        attempt_no: a.attemptNo,
        http_status: a.httpStatus,
        nic_error_code: a.nicErrorCode ?? null,
        nic_error_message: a.nicErrorMessage ?? null,
        request_hash: requestHash ?? null,
        status: a.status,
        duration_ms: a.durationMs,
      }))
    )
  } catch {
    // Non-blocking audit log write
  }
}

// ---------------------------------------------------------------------------
// 1. Check Server .env.local Secret Readiness (never returns secret values)
// ---------------------------------------------------------------------------

export async function getGspEnvStatusAction() {
  return getEnvCredentialsStatus()
}

// ---------------------------------------------------------------------------
// 2. Save GSP Provider Config (Non-Secret Metadata)
// ---------------------------------------------------------------------------

export async function saveGspConfigAction(
  orgId: string,
  config: GspRuntimeConfig
): Promise<{ success: boolean; fallback?: boolean; error?: string }> {
  if (!isUuid(orgId)) {
    return { success: true, fallback: true }
  }
  try {
    const supabase = await createClient()
    const { error } = await supabase.from("einvoice_gsp_configs").upsert(
      {
        org_id: orgId,
        provider: config.provider,
        environment: config.environment,
        base_url: config.baseUrl,
        gstin: config.gstin,
        api_username: config.apiUsername ?? null,
        client_id: config.clientId ?? null,
        max_retries: config.maxRetries,
        is_active: true,
      },
      { onConflict: "org_id" }
    )
    if (error) throw error
    return { success: true }
  } catch {
    return { success: true, fallback: true }
  }
}

// ---------------------------------------------------------------------------
// 3. Test Auth & RSA/AES Signing Handshake
// ---------------------------------------------------------------------------

export async function testGspHandshakeAction(config: GspRuntimeConfig): Promise<{
  success: boolean
  expiresAt?: string
  attempt: GspAttemptLog
  error?: string
}> {
  const res = await authenticateWithGsp(config)
  return {
    success: res.success,
    expiresAt: res.expiresAt,
    attempt: res.attempt,
    error: res.error,
  }
}

// ---------------------------------------------------------------------------
// 4. Generate IRN via Real GSP / NIC IRP Client (with Signing & Retries)
// ---------------------------------------------------------------------------

export async function generateIRNAction(
  invoiceId: string,
  payload: EInvoicePayload,
  config?: GspRuntimeConfig,
  orgId = "org-demo"
): Promise<{
  success: boolean
  irn?: string
  ackNo?: string
  ackDate?: string
  signedQrCode?: string
  qrData?: string
  requestHash?: string
  recoveredFromDuplicate?: boolean
  attempts: GspAttemptLog[]
  errorCode?: string
  error?: string
}> {
  const runtimeConfig: GspRuntimeConfig = config ?? {
    provider: "sandbox_simulator",
    environment: "sandbox",
    baseUrl: "https://einv-apisandbox.nic.in",
    gstin: payload.sellerDtls.gstin,
    maxRetries: 3,
    sandboxScenario: "success",
  }

  const res = await executeGenerateIRN(payload, runtimeConfig)

  await persistApiLogs(
    orgId,
    invoiceId,
    payload.docDtls.no,
    runtimeConfig,
    res.attempts,
    res.requestHash
  )

  if (!res.success || !res.irn) {
    return {
      success: false,
      requestHash: res.requestHash,
      attempts: res.attempts,
      errorCode: res.errorCode,
      error: res.error ?? "IRN generation failed",
    }
  }

  // Persist IRN, AckNo, and SignedQR to invoices table
  const persist = await updateEInvoiceStatusAction(
    invoiceId,
    "generated",
    res.irn,
    res.ackNo
  )
  if (!persist.success) {
    return {
      success: false,
      attempts: res.attempts,
      error: persist.error,
    }
  }

  if (isUuid(invoiceId) && res.signedQrCode) {
    try {
      const supabase = await createClient()
      await supabase
        .from("invoices")
        .update({ e_invoice_signed_qr: res.signedQrCode })
        .eq("id", invoiceId)
    } catch {
      // ignore if migration 010 not yet applied
    }
  }

  return {
    success: true,
    irn: res.irn,
    ackNo: res.ackNo,
    ackDate: res.ackDate,
    signedQrCode: res.signedQrCode,
    qrData: res.signedQrCode,
    requestHash: res.requestHash,
    recoveredFromDuplicate: res.recoveredFromDuplicate,
    attempts: res.attempts,
  }
}

// ---------------------------------------------------------------------------
// 5. Cancel IRN (Enforces NIC 24-Hour Window + Reason Code 1–4)
// ---------------------------------------------------------------------------

export async function cancelIRNAction(
  invoiceId: string,
  options?: {
    irn?: string
    invoiceNo?: string
    ackDate?: string | null
    cancelReasonCode?: "1" | "2" | "3" | "4"
    cancelRemarks?: string
    config?: GspRuntimeConfig
    orgId?: string
  }
): Promise<{
  success: boolean
  attempts: GspAttemptLog[]
  errorCode?: string
  error?: string
}> {
  const runtimeConfig: GspRuntimeConfig = options?.config ?? {
    provider: "sandbox_simulator",
    environment: "sandbox",
    baseUrl: "https://einv-apisandbox.nic.in",
    gstin: "27AABCM1234N1Z5",
    maxRetries: 2,
  }

  const res = await executeCancelIRN({
    irn: options?.irn ?? "",
    ackDate: options?.ackDate,
    cancelReasonCode: options?.cancelReasonCode ?? "2",
    cancelRemarks: options?.cancelRemarks ?? "Cancelled via myBillBook",
    config: runtimeConfig,
  })

  await persistApiLogs(
    options?.orgId ?? "org-demo",
    invoiceId,
    options?.invoiceNo ?? invoiceId,
    runtimeConfig,
    res.attempts
  )

  if (!res.success) {
    return {
      success: false,
      attempts: res.attempts,
      errorCode: res.errorCode,
      error: res.error,
    }
  }

  const dbUpdate = await updateEInvoiceStatusAction(invoiceId, "cancelled")
  if (!dbUpdate.success) {
    return { success: false, attempts: res.attempts, error: dbUpdate.error }
  }

  return { success: true, attempts: res.attempts }
}
