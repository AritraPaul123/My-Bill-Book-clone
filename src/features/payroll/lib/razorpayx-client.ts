import crypto from "crypto"

export interface RazorpayXConfigStatus {
  configured: boolean
  mode: "live" | "test" | "unconfigured"
  accountNumberMasked: string | null
  missingVars: string[]
}

export interface RazorpayXPayoutInput {
  idempotencyKey: string
  amountInr: number
  mode: "IMPS" | "NEFT" | "UPI"
  employeeName: string
  employeePhone: string
  employeeEmail?: string
  employeeRefId: string
  narration: string
  upiId?: string
  bankAccountNumber?: string
  bankIfsc?: string
}

export interface RazorpayXPayoutResult {
  success: boolean
  payoutId?: string
  status?: "queued" | "pending" | "processing" | "processed" | "reversed" | "rejected"
  utr?: string | null
  contactId?: string
  fundAccountId?: string
  rawResponse?: Record<string, unknown>
  error?: string
}

const RAZORPAY_BASE = "https://api.razorpay.com/v1"

export function getRazorpayXConfigStatus(): RazorpayXConfigStatus {
  const keyId = process.env.RAZORPAYX_KEY_ID?.trim()
  const keySecret = process.env.RAZORPAYX_KEY_SECRET?.trim()
  const accountNumber = process.env.RAZORPAYX_ACCOUNT_NUMBER?.trim()

  const missingVars: string[] = []
  if (!keyId) missingVars.push("RAZORPAYX_KEY_ID")
  if (!keySecret) missingVars.push("RAZORPAYX_KEY_SECRET")
  if (!accountNumber) missingVars.push("RAZORPAYX_ACCOUNT_NUMBER")

  if (missingVars.length > 0) {
    return {
      configured: false,
      mode: "unconfigured",
      accountNumberMasked: null,
      missingVars,
    }
  }

  const mode = keyId!.startsWith("rzp_live_") ? "live" : "test"
  const masked =
    accountNumber!.length > 4
      ? `••••${accountNumber!.slice(-4)}`
      : accountNumber!

  return {
    configured: true,
    mode,
    accountNumberMasked: masked,
    missingVars: [],
  }
}

async function razorpayRequest<T>(
  path: string,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>
): Promise<{ ok: boolean; data?: T; error?: string }> {
  const keyId = process.env.RAZORPAYX_KEY_ID?.trim()
  const keySecret = process.env.RAZORPAYX_KEY_SECRET?.trim()

  if (!keyId || !keySecret) {
    return { ok: false, error: "RazorpayX API credentials are not configured." }
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64")

  const res = await fetch(`${RAZORPAY_BASE}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  })

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    const errObj = json.error as { description?: string; reason?: string } | undefined
    return {
      ok: false,
      error:
        errObj?.description ||
        errObj?.reason ||
        `RazorpayX API error (HTTP ${res.status})`,
    }
  }

  return { ok: true, data: json as T }
}

/**
 * Executes a real RazorpayX Payout:
 *   Step 1: Create employee Contact (`/v1/contacts`)
 *   Step 2: Create Fund Account (`/v1/fund_accounts` — bank_account or vpa)
 *   Step 3: Initiate Payout (`/v1/payouts`) with `X-Payout-Idempotency` header
 */
export async function executeRazorpayXPayout(
  input: RazorpayXPayoutInput
): Promise<RazorpayXPayoutResult> {
  const status = getRazorpayXConfigStatus()
  if (!status.configured) {
    return {
      success: false,
      error: `RazorpayX is not configured yet. Add ${status.missingVars.join(", ")} to .env.local to send live automated bank/UPI payouts.`,
    }
  }

  const accountNumber = process.env.RAZORPAYX_ACCOUNT_NUMBER!.trim()
  const amountPaise = Math.round(input.amountInr * 100)

  if (amountPaise < 100) {
    return { success: false, error: "Minimum RazorpayX payout amount is ₹1.00." }
  }

  try {
    // 1. Create Contact
    const contactRes = await razorpayRequest<{ id: string }>("/contacts", {
      name: input.employeeName.trim().slice(0, 50),
      contact: input.employeePhone.replace(/\D/g, "").slice(-10),
      ...(input.employeeEmail ? { email: input.employeeEmail } : {}),
      type: "employee",
      reference_id: input.employeeRefId.slice(0, 40),
    })

    if (!contactRes.ok || !contactRes.data?.id) {
      return { success: false, error: contactRes.error ?? "Failed to register RazorpayX contact." }
    }
    const contactId = contactRes.data.id

    // 2. Create Fund Account (VPA for UPI, bank_account for IMPS/NEFT)
    const fundPayload: Record<string, unknown> =
      input.mode === "UPI"
        ? {
            contact_id: contactId,
            account_type: "vpa",
            vpa: { address: input.upiId?.trim() },
          }
        : {
            contact_id: contactId,
            account_type: "bank_account",
            bank_account: {
              name: input.employeeName.trim().slice(0, 50),
              ifsc: input.bankIfsc?.trim().toUpperCase(),
              account_number: input.bankAccountNumber?.replace(/\s+/g, ""),
            },
          }

    const fundRes = await razorpayRequest<{ id: string }>("/fund_accounts", fundPayload)
    if (!fundRes.ok || !fundRes.data?.id) {
      return { success: false, error: fundRes.error ?? "Failed to register employee bank/UPI fund account." }
    }
    const fundAccountId = fundRes.data.id

    // 3. Execute Payout with strict Idempotency Key (prevents duplicate salary payout!)
    const payoutRes = await razorpayRequest<{
      id: string
      status: RazorpayXPayoutResult["status"]
      utr?: string | null
    }>(
      "/payouts",
      {
        account_number: accountNumber,
        fund_account_id: fundAccountId,
        amount: amountPaise,
        currency: "INR",
        mode: input.mode,
        purpose: "salary",
        queue_if_low_balance: true,
        reference_id: input.idempotencyKey.slice(0, 40),
        narration: input.narration.replace(/[^a-zA-Z0-9 ]/g, " ").trim().slice(0, 30),
      },
      {
        "X-Payout-Idempotency": input.idempotencyKey.slice(0, 36),
      }
    )

    if (!payoutRes.ok || !payoutRes.data?.id) {
      return { success: false, error: payoutRes.error ?? "RazorpayX payout initiation failed." }
    }

    return {
      success: true,
      payoutId: payoutRes.data.id,
      status: payoutRes.data.status ?? "processing",
      utr: payoutRes.data.utr ?? null,
      contactId,
      fundAccountId,
      rawResponse: payoutRes.data as unknown as Record<string, unknown>,
    }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Network error connecting to RazorpayX API.",
    }
  }
}

/**
 * Verifies RazorpayX webhook signature (`x-razorpay-signature`) using HMAC-SHA256.
 */
export function verifyRazorpayXWebhookSignature(
  rawBody: string,
  signature: string,
  secret: string
): boolean {
  if (!signature || !secret) return false
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex")

  const sigBuf = Buffer.from(signature, "utf8")
  const expBuf = Buffer.from(expected, "utf8")
  if (sigBuf.length !== expBuf.length) return false
  return crypto.timingSafeEqual(sigBuf, expBuf)
}
