"use client"

import * as React from "react"
import { ColumnDef } from "@tanstack/react-table"
import {
  MapPin,
  Navigation,
  Clock,
  Calendar,
  Wallet,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  LogIn,
  LogOut,
  FileText,
  Send,
  ShieldCheck,
  ShieldAlert,
  ClipboardCheck,
  CalendarHeart,
  Plus,
  Trash2,
  X,
  Download,
  MessageCircle,
  Pencil,
  Users,
  Lock,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/ui/data-table"
import { formatINR } from "@/lib/utils"
import { useLayoutStore, type UserRole } from "@/components/layout/layout-store"
import {
  getOrgSettingsHydrationAction,
  inviteStaffMemberAction,
  updateStaffMemberAction,
} from "@/features/settings/actions"
import { useOperationsStore } from "@/features/banking/hooks/use-operations-store"
import type { PaymentMode } from "@/features/transactions/types"
import type {
  AttendanceRecord,
  AttendanceStatus,
  FallbackReason,
  GpsTrustAssessment,
  OfficeGeofence,
  OrgHoliday,
  PayrollCalculation,
  PayoutChannel,
  PayoutGatewayStatus,
  RegularizationRequest,
  ShiftPolicy,
  StaffMember,
  StaffPayoutAccount,
} from "../types"
import {
  calculateHaversineMeters,
  computePayrollForStaff,
  computeShiftDurationHours,
  DEFAULT_SHIFT_POLICY,
  evaluateGpsTrust,
} from "../lib/geo-utils"
import {
  buildBankNeftBatchCsv,
  buildSalaryCreditWhatsAppUrl,
} from "../lib/payout-utils"
import {
  verifyAndPunchGeoAction,
  submitRegularizationRequestAction,
  reviewRegularizationAction,
} from "../actions"
import { PayslipModal } from "./payslip-modal"
import {
  DisburseSalaryModal,
  type CompletedPayoutPayload,
} from "./disburse-salary-modal"

const INITIAL_OFFICE: OfficeGeofence = {
  officeLat: 0,
  officeLng: 0,
  radiusMeters: 100,
  officeLabel: "Main Office (Configure in Settings)",
}

const DEMO_STAFF: StaffMember[] = []

const DEFAULT_STAFF_PAYOUT_ACCOUNTS: Record<string, StaffPayoutAccount> = {
  "stf-1": {
    memberId: "stf-1",
    accountHolderName: "Rohan Deshmukh",
    upiId: "rohan.deshmukh@okhdfcbank",
    bankAccountNumber: "50100482910384",
    bankIfsc: "HDFC0000240",
    bankName: "HDFC Bank",
    preferredChannel: "upi_qr",
  },
  "stf-2": {
    memberId: "stf-2",
    accountHolderName: "Neha Kulkarni",
    upiId: "neha.kulkarni@okicici",
    bankAccountNumber: "001801529402",
    bankIfsc: "ICIC0000018",
    bankName: "ICICI Bank",
    preferredChannel: "upi_qr",
  },
  "stf-3": {
    memberId: "stf-3",
    accountHolderName: "Vikram Joshi",
    upiId: "vikram.joshi@oksbi",
    bankAccountNumber: "30918274651",
    bankIfsc: "SBIN0000300",
    bankName: "State Bank of India",
    preferredChannel: "upi_qr",
  },
  "stf-4": {
    memberId: "stf-4",
    accountHolderName: "Sanya Mehta",
    upiId: "sanya.mehta@okaxis",
    bankAccountNumber: "918010042819304",
    bankIfsc: "UTIB0000004",
    bankName: "Axis Bank",
    preferredChannel: "upi_qr",
  },
}

const INITIAL_HOLIDAYS: OrgHoliday[] = []

const INITIAL_REGULARIZATIONS: RegularizationRequest[] = []

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

function generateSeedAttendance(year: number, monthIndex: number): AttendanceRecord[] {
  const logs: AttendanceRecord[] = []
  const todayDay = 21
  const pad = (n: number) => String(n).padStart(2, "0")
  const ym = `${year}-${pad(monthIndex + 1)}`

  DEMO_STAFF.forEach((stf, sIdx) => {
    for (let day = 1; day <= todayDay; day++) {
      const d = new Date(year, monthIndex, day)
      const dow = d.getDay()
      const dateStr = `${ym}-${pad(day)}`

      if (dow === 0) {
        logs.push({
          id: `${stf.id}-${dateStr}`,
          memberId: stf.id,
          date: dateStr,
          workedHours: 0,
          isLate: false,
          status: "holiday",
          notes: "Weekly Off",
        })
        continue
      }

      // Paid public holiday (Nov 1 Diwali): Staff 0 & 2 worked for 2x bonus; others took paid holiday
      if (day === 1 && sIdx !== 0 && sIdx !== 2) {
        logs.push({
          id: `${stf.id}-${dateStr}`,
          memberId: stf.id,
          date: dateStr,
          workedHours: 0,
          isLate: false,
          status: "holiday",
          notes: "Diwali (Paid Holiday)",
        })
        continue
      }

      if (sIdx === 0 && day === 12) {
        logs.push({ id: `${stf.id}-${dateStr}`, memberId: stf.id, date: dateStr, workedHours: 0, isLate: false, status: "unpaid_leave", notes: "Personal Leave (Unpaid)" })
        continue
      }
      if (sIdx === 1 && day === 8) {
        logs.push({ id: `${stf.id}-${dateStr}`, memberId: stf.id, date: dateStr, workedHours: 0, isLate: false, status: "leave", notes: "Sick Leave (Paid)" })
        continue
      }
      if (sIdx === 2 && day === 15) {
        logs.push({ id: `${stf.id}-${dateStr}`, memberId: stf.id, date: dateStr, checkInAt: "10:05", checkOutAt: "14:15", workedHours: 4.17, isLate: true, status: "half_day", checkInLat: 19.0761, checkInLng: 72.8778, checkInDistanceM: 15.2, checkInAccuracyM: 14, verificationMethod: "gps_verified" })
        continue
      }

      const isLate = (day + sIdx) % 7 === 0
      const checkInAt = isLate ? "10:02" : "09:28"
      const checkOutAt = sIdx >= 2 ? "18:30" : "18:15"
      const workedHours = isLate ? 8.2 : sIdx >= 2 ? 9.0 : 8.75

      logs.push({
        id: `${stf.id}-${dateStr}`,
        memberId: stf.id,
        date: dateStr,
        checkInAt,
        checkInLat: 19.07605,
        checkInLng: 72.87772,
        checkInDistanceM: 6.4,
        checkInAccuracyM: 11,
        checkOutAt,
        checkOutLat: 19.07598,
        checkOutLng: 72.87769,
        checkOutDistanceM: 4.1,
        workedHours,
        isLate,
        verificationMethod: "gps_verified",
        status: isLate ? "late" : "present",
      })
    }
  })

  return logs
}

export function PayrollDashboard() {
  const { activeBusiness, activeRole } = useLayoutStore()
  const { accounts, addExpense, addCheque } = useOperationsStore()
  const isAdmin =
    activeRole === "main_super_admin" ||
    activeRole === "super_admin" ||
    activeRole === "admin"

  const [activeTab, setActiveTab] = React.useState<
    "geo" | "directory" | "approvals" | "calendar" | "shifts" | "payroll"
  >("geo")
  const [staffList, setStaffList] = React.useState<StaffMember[]>(DEMO_STAFF)
  const [editingStaffModal, setEditingStaffModal] = React.useState<{
    mode: "create" | "edit"
    staff?: StaffMember
  } | null>(null)
  const [stfName, setStfName] = React.useState("")
  const [stfEmail, setStfEmail] = React.useState("")
  const [stfPhone, setStfPhone] = React.useState("")
  const [stfRole, setStfRole] = React.useState<UserRole>("salesman")
  const [stfDesignation, setStfDesignation] = React.useState("")
  const [stfPayBasis, setStfPayBasis] = React.useState<"monthly" | "hourly">("monthly")
  const [stfBaseSalary, setStfBaseSalary] = React.useState(0)
  const [stfHourlyRate, setStfHourlyRate] = React.useState(0)
  const [stfIsActive, setStfIsActive] = React.useState(true)
  const [stfError, setStfError] = React.useState<string | null>(null)
  const [stfSaving, setStfSaving] = React.useState(false)
  const [inviteShareTarget, setInviteShareTarget] = React.useState<{
    fullName: string
    email: string
    phone: string
    inviteUrl: string
    mailtoUrl: string
    smsUrl: string
    whatsappUrl: string
  } | null>(null)
  const [selectedMonth, setSelectedMonth] = React.useState("2024-11")
  const [selectedStaffId, setSelectedStaffId] = React.useState(DEMO_STAFF[0]?.id ?? "")

  // Office Geofence + Shift Policy + Holidays
  const [office, setOffice] = React.useState<OfficeGeofence>(INITIAL_OFFICE)
  const [editingOffice, setEditingOffice] = React.useState(false)
  const [shiftPolicy, setShiftPolicy] = React.useState<ShiftPolicy>(DEFAULT_SHIFT_POLICY)
  const [holidays, setHolidays] = React.useState<OrgHoliday[]>(INITIAL_HOLIDAYS)
  const [newHolDate, setNewHolDate] = React.useState("2024-12-25")
  const [newHolName, setNewHolName] = React.useState("Christmas Day")

  // Client GPS capture + Anti-Spoof state
  const [gpsCoords, setGpsCoords] = React.useState<{
    lat: number
    lng: number
    accuracy: number
    isDesktopSim?: boolean
  } | null>(null)
  const [gpsLoading, setGpsLoading] = React.useState(false)
  const [punching, setPunching] = React.useState(false)
  const [punchFeedback, setPunchFeedback] = React.useState<{
    type: "success" | "warning" | "error"
    message: string
    distance?: number
    coords?: string
    timestamp?: string
    trust?: GpsTrustAssessment
  } | null>(null)

  // Fallback Regularization Modal/Form state
  const [showFallbackForm, setShowFallbackForm] = React.useState(false)
  const [fallbackReason, setFallbackReason] = React.useState<FallbackReason>("gps_denied")
  const [fallbackAction, setFallbackAction] = React.useState<"check_in" | "check_out" | "full_day">("check_in")
  const [fallbackTime, setFallbackTime] = React.useState("09:30")
  const [fallbackExplanation, setFallbackExplanation] = React.useState("")
  const [regularizations, setRegularizations] = React.useState<RegularizationRequest[]>(
    INITIAL_REGULARIZATIONS
  )

  // Attendance & Payroll state
  const [attendanceLogs, setAttendanceLogs] = React.useState<AttendanceRecord[]>(() =>
    generateSeedAttendance(2024, 10)
  )
  const [paidPayrollMap, setPaidPayrollMap] = React.useState<
    Record<
      string,
      {
        payslipNo: string
        paidAt: string
        paymentMode: PaymentMode
        accountName: string
        expenseNo: string
        utrNumber?: string
        gatewayPayoutId?: string
        payoutChannel?: PayoutChannel
        payoutStatus?: PayoutGatewayStatus
        chequeNo?: string
        recipientSummary?: string
      }
    >
  >({})
  const [staffPayoutAccounts, setStaffPayoutAccounts] = React.useState<
    Record<string, StaffPayoutAccount>
  >(DEFAULT_STAFF_PAYOUT_ACCOUNTS)
  const [payoutBanner, setPayoutBanner] = React.useState<string | null>(null)

  // Hydrate persisted paid payroll & staff bank/UPI details per org
  React.useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const savedPaid = window.localStorage.getItem(`mybillbook_paid_payroll_${activeBusiness.id}`)
      if (savedPaid) setPaidPayrollMap(JSON.parse(savedPaid))
      const savedAccounts = window.localStorage.getItem(`mybillbook_staff_payouts_${activeBusiness.id}`)
      if (savedAccounts) {
        setStaffPayoutAccounts({
          ...DEFAULT_STAFF_PAYOUT_ACCOUNTS,
          ...JSON.parse(savedAccounts),
        })
      }
      const savedStaff = window.localStorage.getItem(`rjtech_staff_directory_${activeBusiness.id}`)
      if (savedStaff) {
        const parsed = JSON.parse(savedStaff) as StaffMember[]
        if (Array.isArray(parsed) && parsed.length > 0) {
          setStaffList(parsed)
        }
      }
    } catch {
      // ignore corrupted storage
    }

    // Hydrate live staff from Supabase (`staff_invitations` + `organization_members`)
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(activeBusiness.id)) {
      void getOrgSettingsHydrationAction(activeBusiness.id).then((res) => {
        if (!res.isLiveDb) return
        if (res.settings) {
          setOffice({
            officeLat: res.settings.officeLat ?? 0,
            officeLng: res.settings.officeLng ?? 0,
            radiusMeters: res.settings.geofenceRadiusMeters ?? 100,
            officeLabel: res.settings.address || res.settings.name || activeBusiness.name,
          })
        }
        if (!res.invitations) return
        const mapped: StaffMember[] = res.invitations.map((m) => ({
          id: m.id,
          orgId: m.orgId,
          name: m.fullName,
          email: m.email,
          role: m.role,
          phone: m.phone || "",
          designation: m.staffCategoryName || m.role.replace(/_/g, " "),
          payBasis: m.hourlyRate > 0 ? "hourly" : "monthly",
          baseSalary: m.baseSalary,
          hourlyRate: m.hourlyRate,
          isActive: m.isActive,
          inviteToken: m.inviteToken,
        }))
        setStaffList(mapped)
        if (mapped.length > 0) {
          setSelectedStaffId((prev) =>
            mapped.some((s) => s.id === prev) ? prev : mapped[0].id
          )
        }
      })
    }
  }, [activeBusiness.id])

  const persistStaffList = (updater: (prev: StaffMember[]) => StaffMember[]) => {
    setStaffList((prev) => {
      const next = updater(prev)
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            `rjtech_staff_directory_${activeBusiness.id}`,
            JSON.stringify(next)
          )
        } catch {
          // ignore quota
        }
      }
      return next
    })
  }

  const openEditStaffModal = (stf?: StaffMember) => {
    if (!isAdmin) return
    setStfError(null)
    if (stf) {
      setStfName(stf.name)
      setStfEmail(stf.email ?? `${stf.name.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@rjtech.in`)
      setStfPhone(stf.phone)
      setStfRole(stf.role)
      setStfDesignation(stf.designation)
      setStfPayBasis(stf.payBasis)
      setStfBaseSalary(stf.baseSalary)
      setStfHourlyRate(stf.hourlyRate)
      setStfIsActive(stf.isActive)
      setEditingStaffModal({ mode: "edit", staff: stf })
    } else {
      setStfName("")
      setStfEmail("")
      setStfPhone("")
      setStfRole("salesman")
      setStfDesignation("Sales Associate")
      setStfPayBasis("monthly")
      setStfBaseSalary(20000)
      setStfHourlyRate(0)
      setStfIsActive(true)
      setEditingStaffModal({ mode: "create" })
    }
  }

  const openShareModalForStaff = (stf: StaffMember) => {
    const emailAddr = (stf.email ?? `${stf.name.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@rjtech.in`).trim().toLowerCase()
    let token = stf.inviteToken
    if (!token) {
      const encoded = btoa(
        unescape(
          encodeURIComponent(
            JSON.stringify({
              orgId: activeBusiness.id,
              orgName: activeBusiness.name,
              fullName: stf.name,
              email: emailAddr,
              role: stf.role,
            })
          )
        )
      )
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "")
      token = `demo-inv-${encoded}`
    }
    const inviteUrl = `${window.location.origin}/invite/${token}`
    const cleanPhone = stf.phone.replace(/\D/g, "")
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone
    const roleLabel = stf.role.replace(/_/g, " ")
    const subject = `Invitation to join ${activeBusiness.name} on RJ Tech (${roleLabel})`
    const messageText = `Hi ${stf.name}, you have been invited to join ${activeBusiness.name} on RJ Tech with the role "${roleLabel}". Open this link to create your password (or log in if already registered) and enter the platform: ${inviteUrl}`
    setInviteShareTarget({
      fullName: stf.name,
      email: emailAddr,
      phone: stf.phone,
      inviteUrl,
      mailtoUrl: `mailto:${encodeURIComponent(emailAddr)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(messageText)}`,
      smsUrl: `sms:${cleanPhone}?body=${encodeURIComponent(messageText)}`,
      whatsappUrl: `https://wa.me/${waPhone}?text=${encodeURIComponent(messageText)}`,
    })
  }

  // Modals
  const [payslipRecord, setPayslipRecord] = React.useState<PayrollCalculation | null>(null)
  const [disburseTarget, setDisburseTarget] = React.useState<PayrollCalculation | null>(null)
  const [editingDay, setEditingDay] = React.useState<string | null>(null)

  const selectedStaff = staffList.find((s) => s.id === selectedStaffId) ?? staffList[0] ?? {
    id: "",
    orgId: activeBusiness.id,
    name: "No Staff Selected",
    role: "salesman" as UserRole,
    phone: "",
    designation: "",
    payBasis: "monthly" as const,
    baseSalary: 0,
    hourlyRate: 0,
    isActive: true,
  }
  const pendingApprovalCount = regularizations.filter((r) => r.status === "pending").length

  const isDesktopBrowser = React.useMemo(() => {
    if (typeof navigator === "undefined") return false
    return !/android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)
  }, [])

  // Live Browser GPS Capture with Fallback Prompt on Permission Denial
  const captureBrowserGPS = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setFallbackReason("gps_denied")
      setShowFallbackForm(true)
      setPunchFeedback({
        type: "warning",
        message: "Browser GPS unavailable. Use the Fallback Approval Request form below.",
      })
      return
    }
    setGpsLoading(true)
    setPunchFeedback(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
          isDesktopSim: isDesktopBrowser,
        })
        setGpsLoading(false)
      },
      (err) => {
        const reason: FallbackReason =
          err.code === 1 ? "gps_denied" : "indoor_inaccuracy"
        setFallbackReason(reason)
        setShowFallbackForm(true)
        setPunchFeedback({
          type: "warning",
          message: `GPS capture failed (${err.message}). Fallback Manager Approval form opened below so staff are never blocked.`,
        })
        setGpsLoading(false)
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    )
  }

  const liveDistance = React.useMemo(() => {
    if (!gpsCoords) return null
    return calculateHaversineMeters(
      gpsCoords.lat,
      gpsCoords.lng,
      office.officeLat,
      office.officeLng
    )
  }, [gpsCoords, office])

  const liveTrust = React.useMemo(() => {
    if (!gpsCoords || liveDistance === null) return null
    return evaluateGpsTrust({
      lat: gpsCoords.lat,
      lng: gpsCoords.lng,
      officeLat: office.officeLat,
      officeLng: office.officeLng,
      distanceMeters: liveDistance,
      radiusMeters: office.radiusMeters,
      accuracyMeters: gpsCoords.accuracy,
      maxAccuracyMeters: shiftPolicy.maxGpsAccuracyMeters,
      isDesktopBrowser: gpsCoords.isDesktopSim ?? isDesktopBrowser,
    })
  }, [gpsCoords, liveDistance, office, shiftPolicy.maxGpsAccuracyMeters, isDesktopBrowser])

  const handleGeoPunch = async (action: "check_in" | "check_out") => {
    if (!gpsCoords) {
      setPunchFeedback({
        type: "warning",
        message: "Capture GPS coordinates first, or use the Fallback Approval Request below.",
      })
      return
    }
    setPunching(true)
    setPunchFeedback(null)

    const res = await verifyAndPunchGeoAction({
      orgId: activeBusiness.id,
      memberId: selectedStaffId,
      action,
      lat: gpsCoords.lat,
      lng: gpsCoords.lng,
      accuracyMeters: gpsCoords.accuracy,
      isDesktopBrowser: gpsCoords.isDesktopSim ?? isDesktopBrowser,
      officeLat: office.officeLat,
      officeLng: office.officeLng,
      geofenceRadiusMeters: office.radiusMeters,
      shiftPolicy,
    })

    if (!res.success) {
      // Auto-open fallback approval form with prefilled reason!
      setFallbackAction(action)
      setFallbackReason(
        res.outcome === "requires_approval"
          ? res.trust?.suggestedReason ?? "indoor_inaccuracy"
          : "field_visit"
      )
      setShowFallbackForm(true)
      setPunchFeedback({
        type: res.outcome === "requires_approval" ? "warning" : "error",
        message: res.error ?? "Punch requires manager approval.",
        distance: res.distanceMeters,
        coords: `${gpsCoords.lat.toFixed(5)}, ${gpsCoords.lng.toFixed(5)} (±${gpsCoords.accuracy}m)`,
        trust: res.trust,
      })
      setPunching(false)
      return
    }

    const todayStr = `${selectedMonth}-22`
    const timeStr = res.timeLabel ?? "09:35"

    setAttendanceLogs((prev) => {
      const existing = prev.find((l) => l.memberId === selectedStaffId && l.date === todayStr)
      if (action === "check_in") {
        const nextRec: AttendanceRecord = {
          id: existing?.id ?? `${selectedStaffId}-${todayStr}`,
          memberId: selectedStaffId,
          date: todayStr,
          checkInAt: timeStr,
          checkInLat: gpsCoords.lat,
          checkInLng: gpsCoords.lng,
          checkInDistanceM: res.distanceMeters,
          checkInAccuracyM: gpsCoords.accuracy,
          checkOutAt: existing?.checkOutAt ?? null,
          workedHours: existing?.workedHours ?? 0,
          isLate: Boolean(res.isLate),
          verificationMethod: "gps_verified",
          spoofRiskScore: res.trust ? 100 - res.trust.trustScore : 0,
          spoofFlags: res.trust?.flags ?? [],
          status: res.isLate ? "late" : "present",
        }
        return existing ? prev.map((l) => (l.id === existing.id ? nextRec : l)) : [...prev, nextRec]
      } else {
        const startTime = existing?.checkInAt ?? shiftPolicy.startTime
        const diffHrs = Math.max(0.5, computeShiftDurationHours(startTime, timeStr))
        const nextRec: AttendanceRecord = {
          id: existing?.id ?? `${selectedStaffId}-${todayStr}`,
          memberId: selectedStaffId,
          date: todayStr,
          checkInAt: startTime,
          checkInLat: existing?.checkInLat ?? gpsCoords.lat,
          checkInLng: existing?.checkInLng ?? gpsCoords.lng,
          checkInDistanceM: existing?.checkInDistanceM ?? res.distanceMeters,
          checkOutAt: timeStr,
          checkOutLat: gpsCoords.lat,
          checkOutLng: gpsCoords.lng,
          checkOutDistanceM: res.distanceMeters,
          workedHours: diffHrs,
          overtimeHours: Math.max(0, Math.round((diffHrs - shiftPolicy.fullDayHours) * 100) / 100),
          isLate: existing?.isLate ?? false,
          verificationMethod: "gps_verified",
          status: diffHrs < shiftPolicy.halfDayHours ? "half_day" : existing?.status ?? "present",
        }
        return existing ? prev.map((l) => (l.id === existing.id ? nextRec : l)) : [...prev, nextRec]
      }
    })

    setPunchFeedback({
      type: "success",
      message: `${action === "check_in" ? "Check-In" : "Check-Out"} GPS verified (Trust ${res.trust?.trustScore ?? 100}/100) for ${selectedStaff.name}!`,
      distance: res.distanceMeters,
      coords: `${gpsCoords.lat.toFixed(5)}, ${gpsCoords.lng.toFixed(5)} (±${gpsCoords.accuracy}m)`,
      timestamp: new Date(res.timestamp ?? Date.now()).toLocaleTimeString("en-IN"),
      trust: res.trust,
    })
    setPunching(false)
  }

  // Submit Fallback Approval Request
  const handleSubmitFallback = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!fallbackExplanation.trim()) return
    const todayStr = `${selectedMonth}-22`
    const res = await submitRegularizationRequestAction({
      orgId: activeBusiness.id,
      memberId: selectedStaffId,
      attendanceDate: todayStr,
      action: fallbackAction,
      requestedTime: fallbackTime,
      fallbackReason,
      explanation: fallbackExplanation,
      capturedLat: gpsCoords?.lat ?? null,
      capturedLng: gpsCoords?.lng ?? null,
      accuracyM: gpsCoords?.accuracy ?? null,
      distanceM: liveDistance ?? null,
      spoofRiskScore: liveTrust ? 100 - liveTrust.trustScore : 0,
      spoofFlags: liveTrust?.flags ?? [],
    })

    if (res.success) {
      const newReq: RegularizationRequest = {
        id: res.requestId ?? `reg-${Date.now()}`,
        memberId: selectedStaffId,
        staffName: selectedStaff.name,
        date: todayStr,
        action: fallbackAction,
        requestedTime: fallbackTime,
        fallbackReason,
        explanation: fallbackExplanation.trim(),
        capturedLat: gpsCoords?.lat ?? null,
        capturedLng: gpsCoords?.lng ?? null,
        accuracyM: gpsCoords?.accuracy ?? null,
        distanceM: liveDistance ?? null,
        spoofRiskScore: liveTrust ? 100 - liveTrust.trustScore : 0,
        spoofFlags: liveTrust?.flags ?? [],
        status: "pending",
        createdAt: new Date().toISOString(),
      }
      setRegularizations((prev) => [newReq, ...prev])
      setFallbackExplanation("")
      setShowFallbackForm(false)
      setPunchFeedback({
        type: "success",
        message: `Fallback request submitted to Manager Approvals Queue for ${selectedStaff.name}.`,
      })
    }
  }

  // Admin Review of Fallback Request
  const handleReviewRequest = async (
    req: RegularizationRequest,
    decision: "approved" | "rejected"
  ) => {
    const res = await reviewRegularizationAction({
      requestId: req.id,
      decision,
      callerRole: activeRole,
    })
    if (!res.success) {
      alert(res.error ?? "Review failed")
      return
    }
    setRegularizations((prev) =>
      prev.map((r) => (r.id === req.id ? { ...r, status: decision } : r))
    )

    // When approved, immediately post into attendance calendar so payroll recalculates!
    if (decision === "approved") {
      setAttendanceLogs((prev) => {
        const existing = prev.find((l) => l.memberId === req.memberId && l.date === req.date)
        const updated: AttendanceRecord = {
          id: existing?.id ?? `${req.memberId}-${req.date}`,
          memberId: req.memberId,
          date: req.date,
          checkInAt: req.action === "check_out" ? existing?.checkInAt ?? shiftPolicy.startTime : req.requestedTime,
          checkOutAt: req.action === "check_out" ? req.requestedTime : req.action === "full_day" ? shiftPolicy.endTime : existing?.checkOutAt ?? null,
          checkInLat: req.capturedLat ?? existing?.checkInLat,
          checkInLng: req.capturedLng ?? existing?.checkInLng,
          checkInDistanceM: req.distanceM ?? existing?.checkInDistanceM,
          checkInAccuracyM: req.accuracyM ?? existing?.checkInAccuracyM,
          workedHours: req.action === "full_day" ? shiftPolicy.fullDayHours : existing?.workedHours || shiftPolicy.fullDayHours,
          isLate: false,
          verificationMethod: "manager_approved",
          status: "present",
          notes: `Manager Approved (${req.fallbackReason.replace("_", " ")})`,
        }
        return existing ? prev.map((l) => (l.id === existing.id ? updated : l)) : [...prev, updated]
      })
    }
  }

  const setDayStatus = (dateStr: string, status: AttendanceStatus) => {
    setAttendanceLogs((prev) => {
      const existing = prev.find((l) => l.memberId === selectedStaffId && l.date === dateStr)
      const workedHours =
        status === "present" || status === "late"
          ? shiftPolicy.fullDayHours
          : status === "half_day"
            ? shiftPolicy.halfDayHours
            : 0
      const updated: AttendanceRecord = {
        id: existing?.id ?? `${selectedStaffId}-${dateStr}`,
        memberId: selectedStaffId,
        date: dateStr,
        checkInAt: workedHours > 0 ? (status === "late" ? "10:05" : shiftPolicy.startTime) : null,
        checkOutAt: workedHours > 0 ? (status === "half_day" ? "14:00" : shiftPolicy.endTime) : null,
        workedHours,
        isLate: status === "late",
        verificationMethod: "manual_override",
        status,
      }
      return existing ? prev.map((l) => (l.id === existing.id ? updated : l)) : [...prev, updated]
    })
    setEditingDay(null)
  }

  // Shift-Aware & Holiday-Aware Payroll Computation
  const payrollRows: PayrollCalculation[] = React.useMemo(() => {
    return staffList.map((stf) => {
      const staffLogs = attendanceLogs.filter(
        (l) => l.memberId === stf.id && l.date.startsWith(selectedMonth)
      )
      const key = `${stf.id}-${selectedMonth}`
      return computePayrollForStaff(
        stf,
        staffLogs,
        selectedMonth,
        paidPayrollMap[key],
        shiftPolicy,
        holidays
      )
    })
  }, [staffList, attendanceLogs, selectedMonth, paidPayrollMap, shiftPolicy, holidays])

  const handleSaveStaffPayoutAccount = (updated: StaffPayoutAccount) => {
    setStaffPayoutAccounts((prev) => {
      const next = { ...prev, [updated.memberId]: updated }
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            `mybillbook_staff_payouts_${activeBusiness.id}`,
            JSON.stringify(next)
          )
        } catch {
          // ignore quota error
        }
      }
      return next
    })
  }

  const handlePayoutCompleted = (result: CompletedPayoutPayload) => {
    if (!disburseTarget) return

    const createdExp = addExpense({
      orgId: activeBusiness.id,
      category: "Salaries",
      description: `Monthly Salary (${disburseTarget.payrollMonth}) — ${disburseTarget.staffName}`,
      vendorName: disburseTarget.staffName,
      baseAmount: disburseTarget.netPay,
      hasGstItc: false,
      gstRate: 0,
      gstAmount: 0,
      totalAmount: disburseTarget.netPay,
      paymentMode: result.paymentMode,
      accountId: result.accountId,
      expenseDate: new Date().toISOString().split("T")[0],
      receiptRef: result.utrNumber || result.payslipNo,
      notes: `Verified Payout (${result.payoutChannel}) • Payslip ${result.payslipNo}${result.utrNumber ? ` • UTR: ${result.utrNumber}` : ""}${result.gatewayPayoutId ? ` • RazorpayX: ${result.gatewayPayoutId}` : ""}`,
    })

    if (result.payoutChannel === "cheque" && result.chequeNo) {
      addCheque({
        orgId: activeBusiness.id,
        chequeNo: result.chequeNo,
        direction: "issued",
        partyName: disburseTarget.staffName,
        bankAccountId: result.accountId,
        drawerBank: result.accountName,
        amount: disburseTarget.netPay,
        chequeDate: result.chequeDate || new Date().toISOString().split("T")[0],
        notes: `Salary Payout (${disburseTarget.payrollMonth}) — ${result.payslipNo}`,
      })
    }

    const key = `${disburseTarget.memberId}-${disburseTarget.payrollMonth}`
    setPaidPayrollMap((prev) => {
      const next = {
        ...prev,
        [key]: {
          payslipNo: result.payslipNo,
          paidAt: result.paidAt,
          paymentMode: result.paymentMode,
          accountName: result.accountName,
          expenseNo: createdExp.expenseNo,
          utrNumber: result.utrNumber,
          gatewayPayoutId: result.gatewayPayoutId,
          payoutChannel: result.payoutChannel,
          payoutStatus: result.payoutStatus,
          chequeNo: result.chequeNo,
          recipientSummary: result.recipientSummary,
        },
      }
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            `mybillbook_paid_payroll_${activeBusiness.id}`,
            JSON.stringify(next)
          )
        } catch {
          // ignore quota error
        }
      }
      return next
    })

    setPayoutBanner(
      `Disbursed ${formatINR(disburseTarget.netPay)} to ${disburseTarget.staffName} (${result.utrNumber ? `UTR: ${result.utrNumber}` : result.payslipNo}) — posted to Expenses (${createdExp.expenseNo}) & debited ${result.accountName}.`
    )
    setDisburseTarget(null)
  }

  const handleDownloadPendingNeftBatch = () => {
    const pendingRows = payrollRows.filter((r) => r.status === "pending")
    if (pendingRows.length === 0) return
    const csv = buildBankNeftBatchCsv(pendingRows, staffPayoutAccounts, activeBusiness.name)
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `Salary-NEFT-Batch-${selectedMonth}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const [calYear, calMonth] = selectedMonth.split("-").map(Number)
  const daysInMonth = new Date(calYear, calMonth, 0).getDate()
  const firstDayOfWeek = (new Date(calYear, calMonth - 1, 1).getDay() + 6) % 7
  const selectedStaffMonthLogs = attendanceLogs.filter(
    (l) => l.memberId === selectedStaffId && l.date.startsWith(selectedMonth)
  )
  const holidayByDate = React.useMemo(
    () => new Map(holidays.map((h) => [h.date, h])),
    [holidays]
  )

  const approvalColumns: ColumnDef<RegularizationRequest>[] = [
    {
      accessorKey: "staffName",
      header: "Staff & Date",
      cell: ({ row }) => (
        <div>
          <div className="font-semibold text-sm">{row.original.staffName}</div>
          <div className="text-xs text-muted-foreground font-mono">
            {row.original.date} • {row.original.action.replace("_", " ")} @ {row.original.requestedTime}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "fallbackReason",
      header: "Fallback Reason & Risk",
      cell: ({ row }) => (
        <div className="space-y-1">
          <Badge
            variant="outline"
            className={
              row.original.fallbackReason === "spoof_flagged"
                ? "text-red-700 border-red-300 bg-red-50 text-[10px]"
                : "text-amber-700 border-amber-300 bg-amber-50 text-[10px]"
            }
          >
            {row.original.fallbackReason.replace("_", " ")}
          </Badge>
          {row.original.accuracyM && (
            <div className="text-[11px] font-mono text-muted-foreground">
              Accuracy: ±{row.original.accuracyM}m • Dist: {row.original.distanceM ?? "—"}m
            </div>
          )}
          {row.original.spoofFlags.length > 0 && (
            <div className="text-[10px] text-destructive max-w-[240px]">
              ⚠ {row.original.spoofFlags[0]}
            </div>
          )}
        </div>
      ),
    },
    {
      accessorKey: "explanation",
      header: "Explanation",
      cell: ({ row }) => <p className="text-xs max-w-[220px]">{row.original.explanation}</p>,
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => {
        const s = row.original.status
        return (
          <Badge
            variant="outline"
            className={
              s === "approved"
                ? "text-emerald-700 border-emerald-300 bg-emerald-50 text-xs"
                : s === "rejected"
                  ? "text-red-700 border-red-300 bg-red-50 text-xs"
                  : "text-amber-700 border-amber-300 bg-amber-50 text-xs"
            }
          >
            {s}
          </Badge>
        )
      },
    },
    {
      id: "actions",
      header: "Manager Action",
      cell: ({ row }) =>
        row.original.status === "pending" ? (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              disabled={!isAdmin}
              className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() => handleReviewRequest(row.original, "approved")}
            >
              Approve
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!isAdmin}
              className="h-7 text-xs text-destructive"
              onClick={() => handleReviewRequest(row.original, "rejected")}
            >
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Reviewed</span>
        ),
    },
  ]

  const payrollColumns: ColumnDef<PayrollCalculation>[] = [
    {
      accessorKey: "staffName",
      header: "Staff Member",
      cell: ({ row }) => (
        <div>
          <div className="font-semibold text-sm">{row.original.staffName}</div>
          <div className="text-xs text-muted-foreground">{row.original.designation}</div>
        </div>
      ),
    },
    {
      accessorKey: "totalWorkedHours",
      header: "Hours / OT / Holiday",
      cell: ({ row }) => (
        <div className="text-xs space-y-0.5 tabular-nums">
          <div className="font-semibold">
            {row.original.totalWorkedHours}h ({row.original.presentDays}d)
          </div>
          <div className="text-muted-foreground">
            OT: <strong className="text-blue-600">{row.original.overtimeHours}h</strong> • Holiday Work:{" "}
            <strong className="text-emerald-600">{row.original.holidayWorkDays}d</strong>
          </div>
        </div>
      ),
    },
    {
      accessorKey: "overtimePay",
      header: "OT + Holiday Bonus",
      cell: ({ row }) => (
        <div className="text-xs tabular-nums">
          <div className="text-blue-600">OT: {formatINR(row.original.overtimePay)}</div>
          <div className="text-emerald-600">Hol: {formatINR(row.original.holidayBonusPay)}</div>
        </div>
      ),
    },
    {
      accessorKey: "deductions",
      header: "Deductions",
      cell: ({ row }) => (
        <span className="tabular-nums text-destructive text-xs">
          {row.original.deductions > 0
            ? `- ${formatINR(row.original.deductions)} (${row.original.unpaidLeaves}d)`
            : "—"}
        </span>
      ),
    },
    {
      accessorKey: "netPay",
      header: "Net Payable",
      cell: ({ row }) => (
        <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
          {formatINR(row.original.netPay)}
        </span>
      ),
    },
    {
      accessorKey: "status",
      header: "Status & UTR",
      cell: ({ row }) =>
        row.original.status === "paid" ? (
          <div className="space-y-0.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              {row.original.payoutStatus === "processing"
                ? "Processing"
                : row.original.payoutStatus === "queued"
                  ? "Queued"
                  : "Paid"}
            </span>
            {row.original.utrNumber && (
              <div className="text-[10px] font-mono text-muted-foreground">
                Ref: {row.original.utrNumber}
              </div>
            )}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
            <Clock className="h-3 w-3" /> Pending
          </span>
        ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const staffInfo = staffList.find((s) => s.id === row.original.memberId)
        const waUrl =
          row.original.status === "paid" && staffInfo?.phone
            ? buildSalaryCreditWhatsAppUrl({
                phone: staffInfo.phone,
                staffName: row.original.staffName,
                orgName: activeBusiness.name,
                payrollMonth: row.original.payrollMonth,
                netPayFormatted: formatINR(row.original.netPay),
                payslipNo: row.original.payslipNo ?? "",
                paymentModeLabel: (row.original.paymentMode ?? "Bank_Transfer").replace("_", " "),
                utrNumber: row.original.utrNumber,
              })
            : null

        return (
          <div className="flex items-center gap-1.5">
            {isAdmin && staffInfo && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs gap-1 text-blue-700 border-blue-200 bg-blue-50/50 hover:bg-blue-100/70"
                onClick={() => openEditStaffModal(staffInfo)}
                title="Edit Staff Details (Super Admin & Admin only)"
              >
                <Pencil className="h-3 w-3" /> Edit
              </Button>
            )}
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setPayslipRecord(row.original)}>
              <FileText className="h-3 w-3" /> Payslip
            </Button>
            {waUrl && (
              <a href={waUrl} target="_blank" rel="noopener noreferrer" title="Send Salary Receipt on WhatsApp">
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs text-emerald-700 border-emerald-300 bg-emerald-50 hover:bg-emerald-100">
                  <MessageCircle className="h-3 w-3" />
                </Button>
              </a>
            )}
            {row.original.status === "pending" && (
              <Button size="sm" className="h-7 text-xs gap-1" onClick={() => setDisburseTarget(row.original)}>
                <Send className="h-3 w-3" /> Pay
              </Button>
            )}
          </div>
        )
      },
    },
  ]

  const totalPayrollOutflow = payrollRows.reduce((s, r) => s + r.netPay, 0)
  const totalPaidPayroll = payrollRows.filter((r) => r.status === "paid").reduce((s, r) => s + r.netPay, 0)

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <MapPin className="h-6 w-6 text-primary" />
            Staff Attendance &amp; Payroll
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Anti-Spoof Geo Check-In · Indoor/Denied Fallback Approvals · Shift Overtime &amp; Holiday Rules
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          {isAdmin && (
            <Button size="sm" onClick={() => openEditStaffModal()} className="gap-1.5 h-9">
              <Plus className="h-4 w-4" /> Add / Invite Staff
            </Button>
          )}
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          />
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-muted w-fit">
        {(
          [
            { id: "directory", label: `Staff Directory (${staffList.length})`, icon: Users },
            { id: "geo", label: "Geo Check-In / Out", icon: Navigation },
            { id: "approvals", label: `Approvals (${pendingApprovalCount})`, icon: ClipboardCheck },
            { id: "calendar", label: "Attendance Calendar", icon: Calendar },
            { id: "shifts", label: "Shifts & Holidays", icon: CalendarHeart },
            { id: "payroll", label: "Automated Payroll", icon: Wallet },
          ] as const
        ).map((t) => {
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                activeTab === t.id
                  ? "bg-background shadow-sm text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* ===================== TAB 0: STAFF DIRECTORY & USER MANAGEMENT ===================== */}
      {activeTab === "directory" && (
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                Staff &amp; User Management Directory
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                View staff members, edit profile/compensation details (Super Admin &amp; Admin only), and send platform invitations via Email, SMS, or WhatsApp.
              </p>
            </div>
            {isAdmin ? (
              <Button size="sm" onClick={() => openEditStaffModal()} className="gap-1.5">
                <Plus className="h-4 w-4" /> Add / Invite Staff
              </Button>
            ) : (
              <Badge variant="outline" className="gap-1 text-xs">
                <Lock className="h-3 w-3" /> Read-Only (Super Admin / Admin required to edit)
              </Badge>
            )}
          </div>

          <DataTable
            columns={[
              {
                accessorKey: "name",
                header: "Staff Member",
                cell: ({ row }) => (
                  <div>
                    <div className="font-semibold text-foreground">{row.original.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {row.original.email || "—"} • {row.original.phone}
                    </div>
                  </div>
                ),
              },
              {
                accessorKey: "designation",
                header: "Designation & Role",
                cell: ({ row }) => (
                  <div>
                    <div className="text-xs font-medium">{row.original.designation}</div>
                    <Badge variant="secondary" className="text-[10px] capitalize mt-0.5">
                      {row.original.role.replace(/_/g, " ")}
                    </Badge>
                  </div>
                ),
              },
              {
                accessorKey: "payBasis",
                header: "Compensation",
                cell: ({ row }) => (
                  <span className="text-xs font-medium tabular-nums">
                    {row.original.payBasis === "hourly"
                      ? `${formatINR(row.original.hourlyRate)}/hr`
                      : `${formatINR(row.original.baseSalary, { showDecimals: false })}/mo`}
                  </span>
                ),
              },
              {
                accessorKey: "isActive",
                header: "Status",
                cell: ({ row }) =>
                  row.original.isActive ? (
                    <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 text-xs">Active</Badge>
                  ) : (
                    <Badge variant="destructive" className="text-xs">Suspended</Badge>
                  ),
              },
              {
                id: "staffActions",
                header: "Actions",
                cell: ({ row }) => {
                  const s = row.original
                  const canEditRow =
                    activeRole === "main_super_admin" ||
                    (activeRole === "super_admin" && s.role !== "main_super_admin") ||
                    (activeRole === "admin" && s.role !== "main_super_admin" && s.role !== "super_admin")
                  if (!canEditRow) {
                    return (
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Lock className="h-3 w-3" /> Admin Only
                      </span>
                    )
                  }
                  return (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs gap-1 text-blue-700 border-blue-200 bg-blue-50/50 hover:bg-blue-100/70"
                        onClick={() => openEditStaffModal(s)}
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                        onClick={() => openShareModalForStaff(s)}
                      >
                        <Send className="h-3 w-3" /> Send Invite
                      </Button>
                    </div>
                  )
                },
              },
            ]}
            data={staffList}
            searchPlaceholder="Search staff by name, email, phone, or role..."
          />
        </div>
      )}

      {/* ===================== TAB 1: ANTI-SPOOF GEO CHECK-IN + FALLBACK ===================== */}
      {activeTab === "geo" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border bg-card p-6 shadow-sm space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-emerald-600" />
                  Anti-Spoof Geofence Punch &amp; Fallback
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Validates Haversine radius ({office.radiusMeters}m), indoor accuracy ceiling (±{shiftPolicy.maxGpsAccuracyMeters}m), and desktop GPS spoofing heuristics.
                </p>
              </div>
              {isAdmin && (
                <Button size="sm" variant="outline" className="text-xs h-8" onClick={() => setEditingOffice(!editingOffice)}>
                  {editingOffice ? "Done" : "Edit Geofence"}
                </Button>
              )}
            </div>

            {/* Office Geofence Info / Editor */}
            <div className="rounded-lg bg-muted/40 border p-3.5 text-xs space-y-2">
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-primary" />
                {office.officeLabel} • Shift: {shiftPolicy.name} ({shiftPolicy.startTime}–{shiftPolicy.endTime}, +{shiftPolicy.graceMinutes}m grace)
              </div>
              {editingOffice ? (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <Input type="number" step="0.0001" value={office.officeLat} onChange={(e) => setOffice({ ...office, officeLat: Number(e.target.value) })} className="h-8 text-xs" />
                  <Input type="number" step="0.0001" value={office.officeLng} onChange={(e) => setOffice({ ...office, officeLng: Number(e.target.value) })} className="h-8 text-xs" />
                  <Input type="number" value={office.radiusMeters} onChange={(e) => setOffice({ ...office, radiusMeters: Number(e.target.value) })} className="h-8 text-xs" />
                </div>
              ) : (
                <div className="flex flex-wrap gap-4 text-muted-foreground font-mono">
                  <span>Lat: {office.officeLat}</span>
                  <span>Lng: {office.officeLng}</span>
                  <span className="text-primary font-semibold">Radius: {office.radiusMeters}m</span>
                  <span>Max Accuracy: ±{shiftPolicy.maxGpsAccuracyMeters}m</span>
                </div>
              )}
            </div>

            {/* Staff Selector */}
            <div className="space-y-1">
              <label className="text-sm font-medium">Staff Member</label>
              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} — {s.designation}</option>
                ))}
              </select>
            </div>

            {/* GPS Capture + Realistic Edge-Case Simulators */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={captureBrowserGPS} disabled={gpsLoading} className="gap-1.5">
                  <Navigation className="h-4 w-4" />
                  {gpsLoading ? "Locating GPS…" : "Capture Live GPS"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setGpsCoords({
                      lat: Number((office.officeLat + 0.00018).toFixed(6)),
                      lng: Number((office.officeLng + 0.00012).toFixed(6)),
                      accuracy: 10,
                      isDesktopSim: false,
                    })
                    setPunchFeedback(null)
                  }}
                >
                  Test Clean Inside (~24m)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-amber-700 border-amber-300"
                  onClick={() => {
                    setGpsCoords({
                      lat: Number((office.officeLat + 0.0003).toFixed(6)),
                      lng: Number((office.officeLng + 0.0002).toFixed(6)),
                      accuracy: 320,
                      isDesktopSim: false,
                    })
                    setPunchFeedback(null)
                  }}
                >
                  Test Indoor Drift (±320m)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-destructive border-destructive/30"
                  onClick={() => {
                    setGpsCoords({
                      lat: office.officeLat,
                      lng: office.officeLng,
                      accuracy: 0,
                      isDesktopSim: true,
                    })
                    setPunchFeedback(null)
                  }}
                >
                  Test Desktop Spoof (0m)
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-xs"
                  onClick={() => {
                    setFallbackReason("gps_denied")
                    setShowFallbackForm(!showFallbackForm)
                  }}
                >
                  GPS Denied / Field Fallback
                </Button>
              </div>

              {gpsCoords && liveTrust && (
                <div className="rounded-lg border p-3 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono">
                      GPS: <strong>{gpsCoords.lat}, {gpsCoords.lng}</strong> (±{gpsCoords.accuracy}m)
                    </span>
                    <div className="flex gap-1.5">
                      <Badge
                        className={
                          liveTrust.riskLevel === "low"
                            ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-100"
                            : liveTrust.riskLevel === "medium"
                              ? "bg-amber-100 text-amber-800 hover:bg-amber-100"
                              : "bg-red-100 text-red-800 hover:bg-red-100"
                        }
                      >
                        Trust {liveTrust.trustScore}/100 ({liveTrust.riskLevel} risk)
                      </Badge>
                      {liveDistance !== null && (
                        <Badge variant="outline">{liveDistance.toFixed(1)}m away</Badge>
                      )}
                    </div>
                  </div>
                  {liveTrust.flags.length > 0 && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-300">
                      {liveTrust.flags.map((f, i) => (
                        <div key={i}>⚠ {f}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Punch Buttons */}
            <div className="grid grid-cols-2 gap-3">
              <Button size="lg" disabled={punching || !gpsCoords} onClick={() => handleGeoPunch("check_in")} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white">
                <LogIn className="h-4 w-4" /> Punch Check-In
              </Button>
              <Button size="lg" variant="outline" disabled={punching || !gpsCoords} onClick={() => handleGeoPunch("check_out")} className="gap-2">
                <LogOut className="h-4 w-4" /> Punch Check-Out
              </Button>
            </div>

            {punchFeedback && (
              <div
                className={`rounded-lg border p-3.5 text-sm flex items-start gap-2.5 ${
                  punchFeedback.type === "success"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : punchFeedback.type === "warning"
                      ? "border-amber-300 bg-amber-50 text-amber-900"
                      : "border-red-300 bg-red-50 text-red-900"
                }`}
              >
                {punchFeedback.type === "success" ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : punchFeedback.type === "warning" ? (
                  <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  <div className="font-semibold text-xs leading-relaxed">{punchFeedback.message}</div>
                  {punchFeedback.coords && (
                    <div className="text-[11px] font-mono opacity-80">
                      {punchFeedback.coords} {punchFeedback.timestamp && `• ${punchFeedback.timestamp}`}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Inline Fallback Approval Request Form */}
            {showFallbackForm && (
              <form onSubmit={handleSubmitFallback} className="rounded-xl border-2 border-amber-300 bg-amber-50/40 dark:bg-amber-950/20 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-300">
                    Submit Fallback Punch for Manager Approval
                  </h3>
                  <Button type="button" variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => setShowFallbackForm(false)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">Reason</label>
                    <select
                      value={fallbackReason}
                      onChange={(e) => setFallbackReason(e.target.value as FallbackReason)}
                      className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="gps_denied">GPS Permission Denied</option>
                      <option value="indoor_inaccuracy">Indoor GPS Drift</option>
                      <option value="spoof_flagged">Spoof Flagged (Review)</option>
                      <option value="field_visit">Client / Field Visit</option>
                      <option value="missed_punch">Missed Punch</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">Action</label>
                    <select
                      value={fallbackAction}
                      onChange={(e) => setFallbackAction(e.target.value as "check_in" | "check_out" | "full_day")}
                      className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs"
                    >
                      <option value="check_in">Check-In</option>
                      <option value="check_out">Check-Out</option>
                      <option value="full_day">Full Day</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium">Time</label>
                    <Input type="time" value={fallbackTime} onChange={(e) => setFallbackTime(e.target.value)} className="h-8 text-xs bg-background" />
                  </div>
                </div>
                <Input
                  value={fallbackExplanation}
                  onChange={(e) => setFallbackExplanation(e.target.value)}
                  placeholder="Explain briefly (e.g. Basement warehouse stock check / Client site visit)…"
                  className="h-8 text-xs bg-background"
                  required
                />
                <div className="flex justify-end">
                  <Button type="submit" size="sm" className="h-8 text-xs gap-1.5">
                    <Send className="h-3.5 w-3.5" /> Route to Manager Approvals
                  </Button>
                </div>
              </form>
            )}
          </div>

          {/* Right: Recent Logs */}
          <div className="lg:col-span-5 rounded-xl border bg-card p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-primary" />
              Recent Punch Logs ({selectedStaff.name})
            </h3>
            <div className="space-y-2 max-h-[450px] overflow-y-auto pr-1">
              {selectedStaffMonthLogs
                .filter((l) => l.checkInAt || l.verificationMethod === "manager_approved")
                .slice(-8)
                .reverse()
                .map((log) => (
                  <div key={log.id} className="rounded-lg border p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {new Date(log.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", weekday: "short" })}
                      </span>
                      <div className="flex items-center gap-1">
                        {log.verificationMethod === "manager_approved" && (
                          <Badge variant="secondary" className="text-[10px] bg-blue-100 text-blue-800">
                            Mgr Approved
                          </Badge>
                        )}
                        {log.isLate && (
                          <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 text-[10px]">Late</Badge>
                        )}
                        <Badge variant="outline" className="text-[10px] tabular-nums">{log.workedHours}h</Badge>
                      </div>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>In: <strong>{log.checkInAt ?? "—"}</strong></span>
                      <span>Out: <strong>{log.checkOutAt ?? "Active"}</strong></span>
                    </div>
                    {log.checkInLat && log.checkInLng && (
                      <div className="text-[10px] font-mono text-muted-foreground">
                        GPS: {log.checkInLat.toFixed(4)}, {log.checkInLng.toFixed(4)}
                        {log.checkInAccuracyM ? ` (±${log.checkInAccuracyM}m)` : ""}
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================== TAB 2: MANAGER APPROVALS QUEUE ===================== */}
      {activeTab === "approvals" && (
        <div className="space-y-4">
          <div className="rounded-xl border bg-card p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              Fallback punches (GPS Denied, Indoor Drift, Spoof Flagged, Field Visits) require Admin review before posting to payroll.
            </span>
            {!isAdmin && (
              <Badge variant="outline" className="text-amber-700 border-amber-300">
                Switch to Admin role to approve/reject
              </Badge>
            )}
          </div>
          <DataTable
            columns={approvalColumns}
            data={regularizations}
            searchPlaceholder="Search staff, reason, explanation…"
          />
        </div>
      )}

      {/* ===================== TAB 3: MONTHLY ATTENDANCE CALENDAR ===================== */}
      {activeTab === "calendar" && (
        <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm font-medium w-fit"
            >
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.payBasis})</option>
              ))}
            </select>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">Present</span>
              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800">Late</span>
              <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800">Public Holiday</span>
              <span className="px-2 py-0.5 rounded bg-red-100 text-red-800">Unpaid Leave</span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="text-center text-xs font-semibold text-muted-foreground py-1">{d}</div>
            ))}
            {Array.from({ length: firstDayOfWeek }).map((_, i) => (
              <div key={`blank-${i}`} className="h-24 rounded-lg bg-muted/20" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1
              const dateStr = `${selectedMonth}-${String(day).padStart(2, "0")}`
              const rec = selectedStaffMonthLogs.find((l) => l.date === dateStr)
              const hol = holidayByDate.get(dateStr)
              const dow = new Date(calYear, calMonth - 1, day).getDay()
              const isWeeklyOff = shiftPolicy.weeklyOffDays.includes(dow)

              const statusStyle: Record<AttendanceStatus, string> = {
                present: "border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/20",
                late: "border-amber-300 bg-amber-50/70 dark:bg-amber-950/20",
                half_day: "border-orange-300 bg-orange-50/70 dark:bg-orange-950/20",
                leave: "border-blue-300 bg-blue-50/70 dark:bg-blue-950/20",
                unpaid_leave: "border-red-300 bg-red-50/70 dark:bg-red-950/20",
                absent: "border-red-300 bg-red-50/70 dark:bg-red-950/20",
                holiday: "border-purple-200 bg-purple-50/50 dark:bg-purple-950/20",
              }

              return (
                <div key={dateStr} className="relative">
                  <button
                    type="button"
                    onClick={() => setEditingDay(editingDay === dateStr ? null : dateStr)}
                    className={`w-full h-24 rounded-lg border p-2 text-left flex flex-col justify-between transition-all hover:ring-2 hover:ring-primary/30 ${
                      rec ? statusStyle[rec.status] : isWeeklyOff ? "border-border bg-muted/30" : "border-dashed bg-background"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-bold">{day}</span>
                      {hol && (
                        <span className="text-[9px] font-semibold px-1 rounded bg-purple-100 text-purple-800 truncate max-w-[65px]">
                          {hol.name}
                        </span>
                      )}
                    </div>
                    {rec && rec.workedHours > 0 ? (
                      <div className="text-[10px] space-y-0.5 tabular-nums">
                        <div className="font-semibold">
                          {rec.workedHours}h {hol ? "★2x" : ""}
                        </div>
                        <div className="text-muted-foreground truncate">
                          {rec.checkInAt}–{rec.checkOutAt ?? ".."}
                        </div>
                      </div>
                    ) : (
                      <div className="text-[10px] text-muted-foreground truncate">
                        {rec?.notes ?? (hol ? hol.name : isWeeklyOff ? "Weekly Off" : "—")}
                      </div>
                    )}
                  </button>

                  {editingDay === dateStr && (
                    <div className="absolute z-20 top-24 left-0 w-40 rounded-lg border bg-popover shadow-lg p-1.5 space-y-1">
                      {(
                        [
                          { st: "present", l: `Present (${shiftPolicy.fullDayHours}h)` },
                          { st: "late", l: "Late Mark" },
                          { st: "half_day", l: `Half Day (${shiftPolicy.halfDayHours}h)` },
                          { st: "leave", l: "Paid Leave" },
                          { st: "unpaid_leave", l: "Unpaid Leave" },
                          { st: "holiday", l: "Holiday / Off" },
                        ] as { st: AttendanceStatus; l: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.st}
                          type="button"
                          onClick={() => setDayStatus(dateStr, opt.st)}
                          className="w-full text-left px-2 py-1 rounded text-xs hover:bg-muted"
                        >
                          {opt.l}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ===================== TAB 4: SHIFT POLICIES & HOLIDAY RULES ===================== */}
      {activeTab === "shifts" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Shift Policy Editor */}
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
            <h2 className="text-base font-semibold">Active Shift &amp; Overtime Rules</h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1 col-span-2">
                <label className="font-medium">Shift Name</label>
                <Input value={shiftPolicy.name} onChange={(e) => setShiftPolicy({ ...shiftPolicy, name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Shift Start (HH:mm)</label>
                <Input type="time" value={shiftPolicy.startTime} onChange={(e) => setShiftPolicy({ ...shiftPolicy, startTime: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Shift End (Supports Overnight)</label>
                <Input type="time" value={shiftPolicy.endTime} onChange={(e) => setShiftPolicy({ ...shiftPolicy, endTime: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Grace Period (Minutes)</label>
                <Input type="number" min={0} max={120} value={shiftPolicy.graceMinutes} onChange={(e) => setShiftPolicy({ ...shiftPolicy, graceMinutes: Number(e.target.value) || 0 })} />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Max Indoor GPS Accuracy (m)</label>
                <Input type="number" min={20} max={1000} value={shiftPolicy.maxGpsAccuracyMeters} onChange={(e) => setShiftPolicy({ ...shiftPolicy, maxGpsAccuracyMeters: Number(e.target.value) || 150 })} />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Full-Day Hours (OT starts above)</label>
                <Input type="number" step={0.5} value={shiftPolicy.fullDayHours} onChange={(e) => setShiftPolicy({ ...shiftPolicy, fullDayHours: Number(e.target.value) || 8 })} />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Overtime Multiplier (e.g. 1.5x)</label>
                <Input type="number" step={0.25} min={1} max={3} value={shiftPolicy.overtimeMultiplier} onChange={(e) => setShiftPolicy({ ...shiftPolicy, overtimeMultiplier: Number(e.target.value) || 1.5 })} />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Weekly Off Days</label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_NAMES.map((name, idx) => {
                  const active = shiftPolicy.weeklyOffDays.includes(idx)
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() =>
                        setShiftPolicy((p) => ({
                          ...p,
                          weeklyOffDays: active
                            ? p.weeklyOffDays.filter((d) => d !== idx)
                            : [...p.weeklyOffDays, idx],
                        }))
                      }
                      className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                        active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {name}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Paid Holidays Manager */}
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-semibold">Paid Public &amp; Festival Holidays</h2>
              <p className="text-xs text-muted-foreground">
                Staff off on a paid holiday receive zero deduction; staff working on a paid holiday earn 2.0x holiday pay.
              </p>
            </div>

            <div className="flex gap-2">
              <Input type="date" value={newHolDate} onChange={(e) => setNewHolDate(e.target.value)} className="w-40 h-9 text-xs" />
              <Input value={newHolName} onChange={(e) => setNewHolName(e.target.value)} placeholder="Holiday name" className="flex-1 h-9 text-xs" />
              <Button
                size="sm"
                className="h-9 gap-1"
                onClick={() => {
                  if (!newHolDate || !newHolName.trim()) return
                  setHolidays((prev) => [
                    ...prev,
                    { id: `hol-${Date.now()}`, date: newHolDate, name: newHolName.trim(), isPaid: true, holidayWorkMultiplier: 2.0 },
                  ])
                  setNewHolName("")
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>

            <div className="divide-y border rounded-lg">
              {holidays.map((h) => (
                <div key={h.id} className="p-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold">{h.name}</div>
                    <div className="text-muted-foreground font-mono">
                      {h.date} • Paid • Work Bonus: {h.holidayWorkMultiplier}x
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                    onClick={() => setHolidays((prev) => prev.filter((x) => x.id !== h.id))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================== TAB 5: AUTOMATED PAYROLL ENGINE ===================== */}
      {activeTab === "payroll" && (
        <div className="space-y-4">
          {payoutBanner && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{payoutBanner}</span>
              </div>
              <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => setPayoutBanner(null)}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="text-xs text-muted-foreground">Total Monthly Payroll (incl. OT &amp; Holiday)</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{formatINR(totalPayrollOutflow)}</div>
            </div>
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="text-xs text-muted-foreground">Disbursed to Expenses &amp; Cash/Bank</div>
              <div className="text-2xl font-bold text-emerald-600 tabular-nums mt-1">{formatINR(totalPaidPayroll)}</div>
            </div>
            <div className="rounded-xl border bg-card p-4 shadow-sm flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-muted-foreground">Pending Salary Payouts</div>
                <div className="text-2xl font-bold text-amber-600 tabular-nums mt-1">
                  {formatINR(totalPayrollOutflow - totalPaidPayroll)}
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1 shrink-0"
                disabled={payrollRows.every((r) => r.status === "paid")}
                onClick={handleDownloadPendingNeftBatch}
                title="Download HDFC/ICICI/SBI bulk NEFT/IMPS upload CSV for all pending salaries"
              >
                <Download className="h-3.5 w-3.5" />
                NEFT CSV
              </Button>
            </div>
          </div>

          <DataTable columns={payrollColumns} data={payrollRows} searchPlaceholder="Search staff member, role…" />
        </div>
      )}

      {/* Payslip Modal */}
      {payslipRecord && (
        <PayslipModal
          record={payslipRecord}
          staffPhone={staffList.find((s) => s.id === payslipRecord.memberId)?.phone}
          orgName={activeBusiness.name}
          orgGstin={activeBusiness.gstin}
          onClose={() => setPayslipRecord(null)}
        />
      )}

      {/* Real Disburse Salary Modal (Live UPI QR / RazorpayX API / NEFT CSV / Cheque / Cash) */}
      {disburseTarget && (
        <DisburseSalaryModal
          orgId={activeBusiness.id}
          orgName={activeBusiness.name}
          target={disburseTarget}
          staffPhone={staffList.find((s) => s.id === disburseTarget.memberId)?.phone ?? ""}
          accounts={accounts}
          initialPayoutAccount={
            staffPayoutAccounts[disburseTarget.memberId] ?? {
              memberId: disburseTarget.memberId,
              accountHolderName: disburseTarget.staffName,
              upiId: "",
              bankAccountNumber: "",
              bankIfsc: "",
              bankName: "",
              preferredChannel: "upi_qr",
            }
          }
          onSavePayoutAccount={handleSaveStaffPayoutAccount}
          onComplete={handlePayoutCompleted}
          onClose={() => setDisburseTarget(null)}
        />
      )}

      {/* Edit / Create Staff Modal (Super Admin & Admin Only) */}
      {editingStaffModal && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setStfError(null)
              setStfSaving(true)
              if (editingStaffModal.mode === "edit" && editingStaffModal.staff) {
                const target = editingStaffModal.staff
                const res = await updateStaffMemberAction({
                  orgId: activeBusiness.id,
                  callerRole: activeRole,
                  memberId: target.id,
                  currentRole: target.role,
                  fullName: stfName.trim(),
                  email: stfEmail.trim(),
                  phone: stfPhone.trim(),
                  role: stfRole,
                  baseSalary: stfPayBasis === "monthly" ? Number(stfBaseSalary) : 0,
                  hourlyRate: stfPayBasis === "hourly" ? Number(stfHourlyRate) : 0,
                  isActive: stfIsActive,
                })
                setStfSaving(false)
                if (!res.success) {
                  setStfError(res.error ?? "Failed to update staff details.")
                  return
                }
                persistStaffList((prev) =>
                  prev.map((s) =>
                    s.id === target.id
                      ? {
                          ...s,
                          name: stfName.trim(),
                          email: stfEmail.trim(),
                          phone: stfPhone.trim(),
                          role: stfRole,
                          designation: stfDesignation.trim() || s.designation,
                          payBasis: stfPayBasis,
                          baseSalary: stfPayBasis === "monthly" ? Number(stfBaseSalary) : 0,
                          hourlyRate: stfPayBasis === "hourly" ? Number(stfHourlyRate) : 0,
                          isActive: stfIsActive,
                        }
                      : s
                  )
                )
                setEditingStaffModal(null)
              } else {
                const res = await inviteStaffMemberAction({
                  orgId: activeBusiness.id,
                  orgName: activeBusiness.name,
                  callerRole: activeRole,
                  fullName: stfName.trim(),
                  email: stfEmail.trim(),
                  phone: stfPhone.trim(),
                  role: stfRole,
                  baseSalary: stfPayBasis === "monthly" ? Number(stfBaseSalary) : 0,
                  hourlyRate: stfPayBasis === "hourly" ? Number(stfHourlyRate) : 0,
                })
                setStfSaving(false)
                if (!res.success) {
                  setStfError(res.error ?? "Failed to add staff member.")
                  return
                }
                const newStf: StaffMember = {
                  id: res.memberId ?? `stf-${Date.now()}`,
                  orgId: activeBusiness.id,
                  name: stfName.trim(),
                  email: stfEmail.trim(),
                  phone: stfPhone.trim(),
                  role: stfRole,
                  designation: stfDesignation.trim() || stfRole.replace(/_/g, " "),
                  payBasis: stfPayBasis,
                  baseSalary: stfPayBasis === "monthly" ? Number(stfBaseSalary) : 0,
                  hourlyRate: stfPayBasis === "hourly" ? Number(stfHourlyRate) : 0,
                  isActive: true,
                  inviteToken: res.inviteToken,
                }
                persistStaffList((prev) => [newStf, ...prev])
                setEditingStaffModal(null)
                if (res.inviteUrl && res.mailtoUrl && res.smsUrl && res.whatsappUrl) {
                  setInviteShareTarget({
                    fullName: newStf.name,
                    email: newStf.email ?? "",
                    phone: newStf.phone,
                    inviteUrl: res.inviteUrl,
                    mailtoUrl: res.mailtoUrl,
                    smsUrl: res.smsUrl,
                    whatsappUrl: res.whatsappUrl,
                  })
                }
              }
            }}
            className="w-full max-w-lg rounded-xl border bg-background p-6 shadow-xl space-y-3.5 my-8"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-semibold">
                  {editingStaffModal.mode === "edit"
                    ? `Edit Staff Details — ${editingStaffModal.staff?.name}`
                    : "Add & Invite Staff Member"}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {editingStaffModal.mode === "edit"
                    ? "Update profile, role, compensation, or active status."
                    : "Create staff profile and launch Email, SMS, or WhatsApp invite."}
                </p>
              </div>
              <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => setEditingStaffModal(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            {stfError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                {stfError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Full Name *</label>
                <Input required value={stfName} onChange={(e) => setStfName(e.target.value)} placeholder="e.g. Rahul Verma" />
              </div>
              <div>
                <label className="text-xs font-medium">Email ID *</label>
                <Input required type="email" value={stfEmail} onChange={(e) => setStfEmail(e.target.value)} placeholder="rahul@shop.in" />
              </div>
              <div>
                <label className="text-xs font-medium">Contact Number *</label>
                <Input required value={stfPhone} onChange={(e) => setStfPhone(e.target.value)} placeholder="9830011223" />
              </div>
              <div>
                <label className="text-xs font-medium">Designation *</label>
                <Input required value={stfDesignation} onChange={(e) => setStfDesignation(e.target.value)} placeholder="e.g. Store Manager" />
              </div>
              <div>
                <label className="text-xs font-medium">Platform Role *</label>
                <select
                  value={stfRole}
                  onChange={(e) => setStfRole(e.target.value as UserRole)}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                >
                  {(activeRole === "main_super_admin" || activeRole === "super_admin") && (
                    <option value="admin">Retailer Admin</option>
                  )}
                  <option value="partner">Partner</option>
                  <option value="store_manager">Store Manager</option>
                  <option value="stock_manager">Stock Manager</option>
                  <option value="salesman">Sales Staff / Cashier</option>
                  <option value="delivery_boy">Delivery Boy</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium">Pay Basis</label>
                <select
                  value={stfPayBasis}
                  onChange={(e) => setStfPayBasis(e.target.value as "monthly" | "hourly")}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="monthly">Monthly Salary</option>
                  <option value="hourly">Hourly Rate</option>
                </select>
              </div>
              {stfPayBasis === "monthly" ? (
                <div>
                  <label className="text-xs font-medium">Base Monthly Salary (₹)</label>
                  <Input type="number" min={0} value={stfBaseSalary} onChange={(e) => setStfBaseSalary(Number(e.target.value))} />
                </div>
              ) : (
                <div>
                  <label className="text-xs font-medium">Hourly Rate (₹/hr)</label>
                  <Input type="number" min={0} value={stfHourlyRate} onChange={(e) => setStfHourlyRate(Number(e.target.value))} />
                </div>
              )}
              {editingStaffModal.mode === "edit" && (
                <label className="flex items-center gap-2 text-xs font-medium pt-5 cursor-pointer">
                  <input type="checkbox" checked={stfIsActive} onChange={(e) => setStfIsActive(e.target.checked)} />
                  Account Active (Uncheck to Suspend)
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingStaffModal(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={stfSaving}>
                {stfSaving
                  ? "Saving..."
                  : editingStaffModal.mode === "edit"
                    ? "Save Staff Changes"
                    : "Create Staff & Open Invite"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Send Invite via App Modal (Email / WhatsApp / SMS) */}
      {inviteShareTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border bg-background p-5 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                Send Invite to {inviteShareTarget.fullName}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Open your Mail, WhatsApp, or SMS app to send the invite link to{" "}
                <strong>{inviteShareTarget.email}</strong> /{" "}
                <strong>{inviteShareTarget.phone}</strong>.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <a
                href={inviteShareTarget.mailtoUrl}
                className="inline-flex items-center justify-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Open Email App ({inviteShareTarget.email})
              </a>
              <a
                href={inviteShareTarget.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Open WhatsApp ({inviteShareTarget.phone})
              </a>
              <a
                href={inviteShareTarget.smsUrl}
                className="inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted"
              >
                Open SMS App ({inviteShareTarget.phone})
              </a>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(inviteShareTarget.inviteUrl)
                  setPayoutBanner("Invite link copied to clipboard!")
                }}
              >
                Copy Invite Link
              </Button>
            </div>
            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={() => setInviteShareTarget(null)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
