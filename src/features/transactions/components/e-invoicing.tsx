"use client"

import * as React from "react"
import {
  FileCheck,
  FileX,
  Clock,
  Eye,
  Zap,
  AlertTriangle,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Copy,
  CheckCircle2,
  Webhook,
  Activity,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/ui/data-table"
import { ColumnDef } from "@tanstack/react-table"
import { formatINR } from "@/lib/utils"
import { generateQRMatrix } from "@/features/tools/lib/barcode-svg"
import { generateEInvoicePayload } from "../lib/e-invoice-utils"
import {
  PROVIDER_ENDPOINTS,
  type GspAttemptLog,
  type GspEnvironment,
  type GspProvider,
  type GspRuntimeConfig,
  type SandboxScenario,
} from "../lib/gsp-client"
import {
  generateIRNAction,
  cancelIRNAction,
  getGspEnvStatusAction,
  saveGspConfigAction,
  testGspHandshakeAction,
} from "../actions/e-invoicing"
import type { Invoice, EInvoiceStatus } from "../types"

interface LoggedApiEvent extends GspAttemptLog {
  id: string
  invoiceNo: string
  provider: string
  environment: string
}

function EStatusBadge({ status }: { status: EInvoiceStatus }) {
  if (status === "generated") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">
        <FileCheck className="h-3 w-3" /> IRN Generated
      </span>
    )
  }
  if (status === "cancelled") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
        <FileX className="h-3 w-3" /> Cancelled
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
      <Clock className="h-3 w-3" /> Pending
    </span>
  )
}

interface EInvoicingManagerProps {
  invoices: Invoice[]
  orgId?: string
  orgName?: string
  orgGstin?: string
  orgAddress?: string
  orgStateCode?: string
  orgPin?: number
  onRefresh?: () => void
}

export function EInvoicingManager({
  invoices,
  orgId = "org-demo",
  orgName = "My Business",
  orgGstin = "27AABCM1234N1Z5",
  orgAddress = "123, MG Road, Mumbai",
  orgStateCode = "27",
  orgPin = 400001,
}: EInvoicingManagerProps) {
  const [processingId, setProcessingId] = React.useState<string | null>(null)
  const [irnResults, setIrnResults] = React.useState<
    Record<
      string,
      {
        irn: string
        ackNo: string
        ackDate?: string
        signedQrCode?: string
        recoveredFromDuplicate?: boolean
      }
    >
  >({})
  const [cancelledIds, setCancelledIds] = React.useState<Record<string, boolean>>({})
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [viewIrnId, setViewIrnId] = React.useState<string | null>(null)

  // GSP Config Panel State
  const [showConfig, setShowConfig] = React.useState(true)
  const [gspConfig, setGspConfig] = React.useState<GspRuntimeConfig>({
    provider: "sandbox_simulator",
    environment: "sandbox",
    baseUrl: PROVIDER_ENDPOINTS.sandbox_simulator.sandbox,
    gstin: orgGstin,
    apiUsername: "",
    clientId: "",
    maxRetries: 3,
    sandboxScenario: "success",
  })
  const [envStatus, setEnvStatus] = React.useState<Record<string, boolean> | null>(null)
  const [handshakeMsg, setHandshakeMsg] = React.useState<{ type: "ok" | "err"; text: string } | null>(null)
  const [testingHandshake, setTestingHandshake] = React.useState(false)

  // Cancel IRN Modal State (NIC Reason Code 1-4)
  const [cancelTarget, setCancelTarget] = React.useState<Invoice | null>(null)
  const [cancelReasonCode, setCancelReasonCode] = React.useState<"1" | "2" | "3" | "4">("2")
  const [cancelRemarks, setCancelRemarks] = React.useState("Data entry mistake")

  // API Attempt & Retry Audit Trail
  const [apiLogs, setApiLogs] = React.useState<LoggedApiEvent[]>([])

  React.useEffect(() => {
    getGspEnvStatusAction().then((status) => setEnvStatus(status))
  }, [])

  const appendAttempts = (invoiceNo: string, attempts: GspAttemptLog[]) => {
    const mapped: LoggedApiEvent[] = attempts.map((a, idx) => ({
      ...a,
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      invoiceNo,
      provider: gspConfig.provider,
      environment: gspConfig.environment,
    }))
    setApiLogs((prev) => [...mapped.reverse(), ...prev])
  }

  const eligibleInvoices = invoices.filter((inv) => inv.invoiceType === "sales_invoice")

  const handleTestHandshake = async () => {
    setTestingHandshake(true)
    setHandshakeMsg(null)
    await saveGspConfigAction(orgId, gspConfig)
    const res = await testGspHandshakeAction(gspConfig)
    appendAttempts("AUTH-TEST", [res.attempt])
    if (res.success) {
      setHandshakeMsg({
        type: "ok",
        text: `Auth & Signing handshake succeeded (${res.attempt.durationMs}ms). Token valid until ${res.expiresAt ? new Date(res.expiresAt).toLocaleTimeString("en-IN") : "6h"}.`,
      })
    } else {
      setHandshakeMsg({ type: "err", text: res.error ?? "Handshake failed" })
    }
    setTestingHandshake(false)
  }

  const handleGenerateIRN = async (invoice: Invoice) => {
    setProcessingId(invoice.id)
    setErrors((prev) => {
      const n = { ...prev }
      delete n[invoice.id]
      return n
    })
    try {
      const payload = generateEInvoicePayload(
        invoice,
        gspConfig.gstin || orgGstin,
        orgName,
        orgAddress,
        orgStateCode,
        orgPin
      )
      const result = await generateIRNAction(invoice.id, payload, gspConfig, orgId)
      appendAttempts(invoice.invoiceNo, result.attempts)

      if (result.success && result.irn) {
        setIrnResults((prev) => ({
          ...prev,
          [invoice.id]: {
            irn: result.irn!,
            ackNo: result.ackNo ?? "",
            ackDate: result.ackDate,
            signedQrCode: result.signedQrCode,
            recoveredFromDuplicate: result.recoveredFromDuplicate,
          },
        }))
        setCancelledIds((prev) => {
          const n = { ...prev }
          delete n[invoice.id]
          return n
        })
      } else {
        setErrors((prev) => ({
          ...prev,
          [invoice.id]: result.error ?? "IRN generation failed",
        }))
      }
    } catch (err) {
      setErrors((prev) => ({ ...prev, [invoice.id]: String(err) }))
    } finally {
      setProcessingId(null)
    }
  }

  const handleConfirmCancelIRN = async () => {
    if (!cancelTarget) return
    const inv = cancelTarget
    setProcessingId(inv.id)
    const existing = irnResults[inv.id]
    const result = await cancelIRNAction(inv.id, {
      irn: existing?.irn ?? inv.eInvoiceIrn ?? "",
      invoiceNo: inv.invoiceNo,
      ackDate: existing?.ackDate ?? inv.eInvoiceAckDate,
      cancelReasonCode,
      cancelRemarks,
      config: gspConfig,
      orgId,
    })
    appendAttempts(inv.invoiceNo, result.attempts)

    if (!result.success) {
      setErrors((prev) => ({
        ...prev,
        [inv.id]: result.error ?? "Cancel failed",
      }))
    } else {
      setCancelledIds((prev) => ({ ...prev, [inv.id]: true }))
      setErrors((prev) => {
        const n = { ...prev }
        delete n[inv.id]
        return n
      })
    }
    setCancelTarget(null)
    setProcessingId(null)
  }

  const handleCopyPayload = (inv: Invoice) => {
    const payload = generateEInvoicePayload(
      inv,
      gspConfig.gstin || orgGstin,
      orgName,
      orgAddress,
      orgStateCode,
      orgPin
    )
    navigator.clipboard?.writeText(JSON.stringify(payload, null, 2))
    setHandshakeMsg({ type: "ok", text: `Copied NIC v1.1 JSON payload for ${inv.invoiceNo} to clipboard.` })
  }

  const columns: ColumnDef<Invoice>[] = [
    {
      accessorKey: "invoiceNo",
      header: "Invoice No",
      cell: ({ row }) => (
        <span className="font-mono text-sm font-medium">{row.original.invoiceNo}</span>
      ),
    },
    {
      accessorKey: "partyName",
      header: "Party",
      cell: ({ row }) => (
        <div>
          <div className="text-sm font-medium">{row.original.partyName ?? "—"}</div>
          {row.original.partyGstin && (
            <div className="text-xs text-muted-foreground font-mono">{row.original.partyGstin}</div>
          )}
        </div>
      ),
    },
    {
      accessorKey: "invoiceDate",
      header: "Date",
      cell: ({ row }) => new Date(row.original.invoiceDate).toLocaleDateString("en-IN"),
    },
    {
      accessorKey: "totalAmount",
      header: "Amount",
      cell: ({ row }) => (
        <span className="font-semibold tabular-nums">{formatINR(row.original.totalAmount)}</span>
      ),
    },
    {
      accessorKey: "eInvoiceStatus",
      header: "E-Invoice Status",
      cell: ({ row }) => {
        const localRes = irnResults[row.original.id]
        const effectiveStatus: EInvoiceStatus = cancelledIds[row.original.id]
          ? "cancelled"
          : localRes
            ? "generated"
            : row.original.eInvoiceStatus
        return (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <EStatusBadge status={effectiveStatus} />
              {localRes?.recoveredFromDuplicate && (
                <Badge variant="outline" className="text-[10px] text-blue-700 border-blue-300">
                  2150 Recovered
                </Badge>
              )}
            </div>
            {(localRes?.irn || row.original.eInvoiceIrn) && (
              <div className="text-xs font-mono text-muted-foreground truncate max-w-[150px]">
                {(localRes?.irn ?? row.original.eInvoiceIrn ?? "").slice(0, 18)}…
              </div>
            )}
            {errors[row.original.id] && (
              <div className="flex items-start gap-1 text-xs text-destructive max-w-[240px]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{errors[row.original.id]}</span>
              </div>
            )}
          </div>
        )
      },
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const inv = row.original
        const isProcessing = processingId === inv.id
        const localResult = irnResults[inv.id]
        const hasIrn = !!(localResult?.irn ?? inv.eInvoiceIrn)
        const status: EInvoiceStatus = cancelledIds[inv.id]
          ? "cancelled"
          : localResult
            ? "generated"
            : inv.eInvoiceStatus

        return (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap gap-1">
              {status === "pending" && (
                <Button
                  size="sm"
                  className="h-7 gap-1 text-xs"
                  onClick={() => handleGenerateIRN(inv)}
                  disabled={isProcessing}
                >
                  {isProcessing ? (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  ) : (
                    <Zap className="h-3 w-3" />
                  )}
                  {isProcessing ? "Signing & Sending…" : "Generate IRN"}
                </Button>
              )}
              {hasIrn && status !== "cancelled" && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-xs"
                    onClick={() => setViewIrnId(viewIrnId === inv.id ? null : inv.id)}
                  >
                    <Eye className="h-3 w-3" />
                    {viewIrnId === inv.id ? "Hide QR" : "View IRN & QR"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-xs text-destructive"
                    onClick={() => setCancelTarget(inv)}
                    disabled={isProcessing}
                  >
                    <FileX className="h-3 w-3" />
                    Cancel IRN
                  </Button>
                </>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 text-xs"
                onClick={() => handleCopyPayload(inv)}
                title="Copy NIC v1.1 JSON"
              >
                <Copy className="h-3 w-3" /> JSON
              </Button>
            </div>

            {/* Signed IRN & Vector QR Detail Panel */}
            {viewIrnId === inv.id && hasIrn && (() => {
              const r = localResult ?? {
                irn: inv.eInvoiceIrn!,
                ackNo: inv.eInvoiceAckNo ?? "",
                signedQrCode: inv.eInvoiceQr ?? inv.eInvoiceIrn!,
              }
              const qrGrid = generateQRMatrix(r.signedQrCode || r.irn, 21)
              return (
                <div className="mt-1 p-3 rounded-lg border bg-muted/40 flex items-start gap-3 text-xs max-w-sm">
                  <svg viewBox="0 0 21 21" className="w-16 h-16 shrink-0 bg-white p-1 rounded border">
                    {qrGrid.map((rowArr, rIdx) =>
                      rowArr.map((on, cIdx) =>
                        on ? (
                          <rect key={`${rIdx}-${cIdx}`} x={cIdx} y={rIdx} width={1} height={1} fill="#000" />
                        ) : null
                      )
                    )}
                  </svg>
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold flex items-center gap-1 text-emerald-700">
                      <ShieldCheck className="h-3.5 w-3.5" /> Signed IRN &amp; QR
                    </div>
                    <div className="font-mono text-[10px] break-all text-muted-foreground">
                      <strong>IRN:</strong> {r.irn}
                    </div>
                    {r.ackNo && (
                      <div className="text-[10px]">
                        <strong>Ack No:</strong> <span className="font-mono">{r.ackNo}</span>
                      </div>
                    )}
                  </div>
                </div>
              )
            })()}
          </div>
        )
      },
    },
  ]

  const logColumns: ColumnDef<LoggedApiEvent>[] = [
    {
      accessorKey: "timestamp",
      header: "Time",
      cell: ({ row }) => (
        <span className="text-xs font-mono whitespace-nowrap">
          {new Date(row.original.timestamp).toLocaleTimeString("en-IN")}
        </span>
      ),
    },
    { accessorKey: "invoiceNo", header: "Invoice", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.invoiceNo}</span> },
    { accessorKey: "action", header: "Action", cell: ({ row }) => <Badge variant="outline" className="text-[11px] font-mono">{row.original.action}</Badge> },
    { accessorKey: "attemptNo", header: "Attempt", cell: ({ row }) => <span className="text-xs font-mono">#{row.original.attemptNo}</span> },
    {
      accessorKey: "status",
      header: "Outcome",
      cell: ({ row }) => {
        const s = row.original.status
        return (
          <div className="space-y-0.5">
            <Badge
              variant="outline"
              className={
                s === "success"
                  ? "text-emerald-700 border-emerald-300 bg-emerald-50 text-[10px]"
                  : s === "retryable_error"
                    ? "text-amber-700 border-amber-300 bg-amber-50 text-[10px]"
                    : "text-red-700 border-red-300 bg-red-50 text-[10px]"
              }
            >
              HTTP {row.original.httpStatus} • {s.replace("_", " ")}
            </Badge>
            {row.original.nicErrorMessage && (
              <div className="text-[11px] text-muted-foreground">
                [{row.original.nicErrorCode}] {row.original.nicErrorMessage}
              </div>
            )}
          </div>
        )
      },
    },
    {
      accessorKey: "durationMs",
      header: "Latency",
      cell: ({ row }) => <span className="text-xs font-mono text-muted-foreground">{row.original.durationMs}ms</span>,
    },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Zap className="h-5 w-5 text-primary" />
            E-Invoicing (Real NIC IRP / GSP Gateway)
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            RSA/AES-256 Payload Signing · Exponential Backoff Retries · NIC 2150 Duplicate Recovery · Signed Webhooks
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowConfig(!showConfig)}
          className="gap-1.5 self-start"
        >
          <Settings2 className="h-4 w-4" />
          {showConfig ? "Hide GSP Gateway Config" : "Configure GSP / Keys"}
        </Button>
      </div>

      {/* ===================== GSP CREDENTIALS, SIGNING & WEBHOOK PANEL ===================== */}
      {showConfig && (
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold">GSP / NIC IRP Credentials &amp; Retry Policy</span>
            </div>
            <Badge
              variant="outline"
              className={
                gspConfig.environment === "production"
                  ? "text-red-700 border-red-300 bg-red-50"
                  : "text-blue-700 border-blue-300 bg-blue-50"
              }
            >
              {gspConfig.environment.toUpperCase()}
            </Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">GSP / IRP Provider</label>
              <select
                value={gspConfig.provider}
                onChange={(e) => {
                  const provider = e.target.value as GspProvider
                  setGspConfig((prev) => ({
                    ...prev,
                    provider,
                    baseUrl: PROVIDER_ENDPOINTS[provider][prev.environment],
                  }))
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              >
                {(Object.keys(PROVIDER_ENDPOINTS) as GspProvider[]).map((k) => (
                  <option key={k} value={k}>
                    {PROVIDER_ENDPOINTS[k].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Environment</label>
              <select
                value={gspConfig.environment}
                onChange={(e) => {
                  const environment = e.target.value as GspEnvironment
                  setGspConfig((prev) => ({
                    ...prev,
                    environment,
                    baseUrl: PROVIDER_ENDPOINTS[prev.provider][environment],
                  }))
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="sandbox">Sandbox (Testing)</option>
                <option value="production">Production (Live NIC IRP)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Max Backoff Retries</label>
              <select
                value={gspConfig.maxRetries}
                onChange={(e) =>
                  setGspConfig((prev) => ({ ...prev, maxRetries: Number(e.target.value) }))
                }
                className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              >
                {[0, 1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} retries (exponential backoff)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1 md:col-span-2">
              <label className="text-xs font-medium">GSP API Base URL</label>
              <Input
                value={gspConfig.baseUrl}
                onChange={(e) => setGspConfig((prev) => ({ ...prev, baseUrl: e.target.value }))}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Seller GSTIN</label>
              <Input
                value={gspConfig.gstin}
                onChange={(e) =>
                  setGspConfig((prev) => ({ ...prev, gstin: e.target.value.toUpperCase() }))
                }
                className="h-9 text-xs font-mono uppercase"
              />
            </div>
          </div>

          {/* Sandbox Retry & Error Fault-Injection Selector */}
          {gspConfig.provider === "sandbox_simulator" && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-blue-800 dark:text-blue-300">
                  Sandbox Protocol Scenario:
                </span>{" "}
                <span className="text-muted-foreground">
                  Test real retry backoff, NIC 2150 recovery, and fatal schema validation.
                </span>
              </div>
              <select
                value={gspConfig.sandboxScenario ?? "success"}
                onChange={(e) =>
                  setGspConfig((prev) => ({
                    ...prev,
                    sandboxScenario: e.target.value as SandboxScenario,
                  }))
                }
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
              >
                <option value="success">Normal Signed IRN Success</option>
                <option value="transient_503_then_recover">Simulate 503 Busy → Auto-Retry (3 Attempts)</option>
                <option value="duplicate_2150_recover">Simulate NIC 2150 Duplicate → Auto GET IRN Recovery</option>
                <option value="invalid_hsn_fatal">Simulate NIC 2283 Fatal HSN Error (No Retry)</option>
              </select>
            </div>
          )}

          {/* Server .env.local Secret Readiness & Webhook URL */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
              <div className="font-semibold">Server-Side Secrets (.env.local)</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: "hasClientId", label: "GSP_CLIENT_ID" },
                  { key: "hasClientSecret", label: "GSP_CLIENT_SECRET" },
                  { key: "hasUsername", label: "GSP_USERNAME" },
                  { key: "hasPassword", label: "GSP_PASSWORD" },
                  { key: "hasPublicKeyPem", label: "GSP_PUBLIC_KEY_PEM" },
                  { key: "hasWebhookSecret", label: "GSP_WEBHOOK_SECRET" },
                ].map((s) => {
                  const ok = Boolean(envStatus?.[s.key])
                  return (
                    <Badge
                      key={s.key}
                      variant="outline"
                      className={`font-mono text-[10px] ${
                        ok
                          ? "text-emerald-700 border-emerald-300 bg-emerald-50"
                          : "text-muted-foreground"
                      }`}
                    >
                      {ok ? "✓" : "○"} {s.label}
                    </Badge>
                  )
                })}
              </div>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
              <div className="font-semibold flex items-center gap-1.5">
                <Webhook className="h-3.5 w-3.5 text-primary" />
                Async GSP Webhook Receiver (HMAC-SHA256 Verified)
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 bg-background border rounded px-2 py-1 text-[11px] truncate">
                  POST /api/webhooks/einvoice
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1"
                  onClick={() => {
                    const url = `${window.location.origin}/api/webhooks/einvoice`
                    navigator.clipboard?.writeText(url)
                    setHandshakeMsg({ type: "ok", text: `Copied webhook URL: ${url}` })
                  }}
                >
                  <Copy className="h-3 w-3" /> Copy
                </Button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {handshakeMsg ? (
              <div
                className={`text-xs flex items-center gap-1.5 font-medium ${
                  handshakeMsg.type === "ok" ? "text-emerald-700" : "text-destructive"
                }`}
              >
                {handshakeMsg.type === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                {handshakeMsg.text}
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">
                Secrets stay strictly server-side; never shipped to the client bundle.
              </span>
            )}
            <Button
              size="sm"
              onClick={handleTestHandshake}
              disabled={testingHandshake}
              className="gap-1.5"
            >
              <ShieldCheck className="h-4 w-4" />
              {testingHandshake ? "Testing Auth…" : "Save & Test Auth Handshake"}
            </Button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Total Sales Invoices", value: eligibleInvoices.length, color: "" },
          {
            label: "IRN Generated",
            value: eligibleInvoices.filter(
              (i) =>
                !cancelledIds[i.id] &&
                (Boolean(irnResults[i.id]) || i.eInvoiceStatus === "generated")
            ).length,
            color: "text-emerald-600",
          },
          {
            label: "Pending IRN",
            value: eligibleInvoices.filter(
              (i) =>
                !cancelledIds[i.id] &&
                !irnResults[i.id] &&
                i.eInvoiceStatus === "pending"
            ).length,
            color: "text-amber-600",
          },
        ].map((s) => (
          <div key={s.label} className="rounded-lg border bg-card p-4 text-center">
            <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
            <div className="text-xs text-muted-foreground mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Invoices Table */}
      <DataTable
        columns={columns}
        data={eligibleInvoices}
        searchPlaceholder="Search invoices for e-invoicing…"
      />

      {/* API Attempt & Retry Audit Trail */}
      {apiLogs.length > 0 && (
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            Live GSP API Attempts, Retries &amp; Error Audit Log ({apiLogs.length})
          </h3>
          <DataTable
            columns={logColumns}
            data={apiLogs}
            searchPlaceholder="Search attempts, NIC codes…"
            initialPageSize={10}
          />
        </div>
      )}

      {/* ===================== NIC CANCEL IRN REASON MODAL ===================== */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-base font-semibold text-destructive flex items-center gap-2">
                <FileX className="h-5 w-5" />
                Cancel IRN — {cancelTarget.invoiceNo}
              </h2>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setCancelTarget(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              NIC allows IRN cancellation strictly within <strong>24 hours</strong> of acknowledgement (Error 2270 afterwards). Select the official NIC cancellation reason code:
            </p>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">NIC Reason Code (CnlRsn)</label>
                <select
                  value={cancelReasonCode}
                  onChange={(e) => setCancelReasonCode(e.target.value as "1" | "2" | "3" | "4")}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="1">1 — Duplicate</option>
                  <option value="2">2 — Data Entry Mistake</option>
                  <option value="3">3 — Order Cancelled</option>
                  <option value="4">4 — Others</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Cancellation Remarks (CnlRem)</label>
                <Input
                  value={cancelRemarks}
                  onChange={(e) => setCancelRemarks(e.target.value)}
                  maxLength={100}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setCancelTarget(null)}>Keep IRN</Button>
              <Button variant="destructive" onClick={handleConfirmCancelIRN}>
                Submit IRN Cancellation
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
