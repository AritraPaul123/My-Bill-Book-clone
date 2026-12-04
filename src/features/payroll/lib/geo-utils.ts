import type {
  AttendanceRecord,
  GpsTrustAssessment,
  OrgHoliday,
  PayrollCalculation,
  ShiftPolicy,
  StaffMember,
} from "../types"

const EARTH_RADIUS_METERS = 6371000

export const DEFAULT_SHIFT_POLICY: ShiftPolicy = {
  id: "shift-general",
  name: "General Day Shift",
  startTime: "09:30",
  endTime: "18:30",
  graceMinutes: 15,
  halfDayHours: 4.5,
  fullDayHours: 8.0,
  overtimeMultiplier: 1.5,
  weeklyOffDays: [0], // Sunday
  maxGpsAccuracyMeters: 150,
}

/**
 * Exact Haversine formula computing great-circle distance in meters
 * between two WGS-84 latitude/longitude coordinates.
 */
export function calculateHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(EARTH_RADIUS_METERS * c * 100) / 100
}

/**
 * Computes shift worked hours cleanly, including overnight shifts (e.g. 22:00 -> 06:00).
 */
export function computeShiftDurationHours(startHHmm: string, endHHmm: string): number {
  const [sh, sm] = startHHmm.split(":").map(Number)
  const [eh, em] = endHHmm.split(":").map(Number)
  let diffMins = eh * 60 + em - (sh * 60 + sm)
  if (diffMins < 0) diffMins += 24 * 60 // overnight crossing midnight
  return Math.round((diffMins / 60) * 100) / 100
}

/**
 * Checks whether a check-in time exceeds shift startTime + graceMinutes.
 */
export function isCheckInLateForShift(checkInHHmm: string, shift: ShiftPolicy): boolean {
  const [ch, cm] = checkInHHmm.split(":").map(Number)
  const [sh, sm] = shift.startTime.split(":").map(Number)
  const checkMins = ch * 60 + cm
  const cutoffMins = sh * 60 + sm + shift.graceMinutes
  return checkMins > cutoffMins
}

/**
 * Anti-Spoofing & Indoor GPS Accuracy Trust Evaluator.
 * Catches:
 *  - Indoor/cell-tower GPS drift (accuracy > shift.maxGpsAccuracyMeters)
 *  - Chrome DevTools / desktop spoofing (0m–1m artificial accuracy or exact pin match)
 *  - Truncated/synthetic coordinates
 *  - Impossible travel velocity (> 120 km/h) vs previous punch
 */
export function evaluateGpsTrust(params: {
  lat: number
  lng: number
  officeLat: number
  officeLng: number
  distanceMeters: number
  radiusMeters: number
  accuracyMeters?: number | null
  maxAccuracyMeters?: number
  isDesktopBrowser?: boolean
  previousPunch?: { lat: number; lng: number; timestampIso: string } | null
}): GpsTrustAssessment {
  const flags: string[] = []
  let riskPoints = 0
  const maxAcc = params.maxAccuracyMeters ?? 150

  // 1. Artificial zero / sub-meter accuracy (DevTools Sensors or mock GPS app)
  if (params.accuracyMeters !== null && params.accuracyMeters !== undefined) {
    if (params.accuracyMeters <= 1) {
      flags.push(`ZERO_OR_SYNTHETIC_ACCURACY (±${params.accuracyMeters}m is unrealistic for consumer GPS)`)
      riskPoints += 55
    } else if (params.accuracyMeters > maxAcc) {
      flags.push(`INDOOR_LOW_ACCURACY (GPS uncertainty ±${Math.round(params.accuracyMeters)}m exceeds ${maxAcc}m limit)`)
      riskPoints += 35
    }
  }

  // 2. Exact match to office pin on a desktop browser (classic browser override)
  if (params.distanceMeters < 0.5 && params.isDesktopBrowser) {
    flags.push("DESKTOP_EXACT_PIN_MATCH (0.0m offset on desktop browser suggests DevTools override)")
    riskPoints += 50
  }

  // 3. Impossible velocity / teleportation check against prior punch
  if (params.previousPunch) {
    const distM = calculateHaversineMeters(
      params.previousPunch.lat,
      params.previousPunch.lng,
      params.lat,
      params.lng
    )
    const elapsedHours = Math.max(
      1 / 3600,
      (Date.now() - new Date(params.previousPunch.timestampIso).getTime()) / 3600000
    )
    const speedKmh = distM / 1000 / elapsedHours
    if (distM > 1000 && speedKmh > 120) {
      flags.push(`IMPOSSIBLE_TRAVEL_SPEED (${Math.round(speedKmh)} km/h since last punch)`)
      riskPoints += 70
    }
  }

  // 4. Truncated coordinates (<= 2 decimals)
  const latDec = (String(params.lat).split(".")[1] || "").length
  const lngDec = (String(params.lng).split(".")[1] || "").length
  if (latDec <= 2 && lngDec <= 2) {
    flags.push("LOW_PRECISION_COORDS (Coordinates appear manually typed or truncated)")
    riskPoints += 30
  }

  const clampedRisk = Math.min(100, riskPoints)
  const trustScore = Math.max(0, 100 - clampedRisk)
  const riskLevel: GpsTrustAssessment["riskLevel"] =
    clampedRisk >= 50 ? "high" : clampedRisk >= 25 ? "medium" : "low"

  let suggestedReason: GpsTrustAssessment["suggestedReason"]
  if (clampedRisk >= 50) suggestedReason = "spoof_flagged"
  else if (
    params.accuracyMeters !== null &&
    params.accuracyMeters !== undefined &&
    params.accuracyMeters > maxAcc
  ) {
    suggestedReason = "indoor_inaccuracy"
  }

  const requiresApproval = clampedRisk >= 35

  return {
    trustScore,
    riskLevel,
    requiresApproval,
    suggestedReason,
    flags,
  }
}

/**
 * Shift-Aware & Holiday-Aware Automated Payroll Engine:
 *  - Hourly staff: regular_hours * hourly_rate + overtime_hours * hourly_rate * overtimeMultiplier + holidayWorkBonus
 *  - Monthly salaried staff: base_salary - unpaid_leave_deduction + overtimePay + holidayWorkBonus
 *  - Respects Paid Public Holidays & Weekly Offs (zero deduction when off; double-pay bonus if worked!)
 */
export function computePayrollForStaff(
  staff: StaffMember,
  monthLogs: AttendanceRecord[],
  payrollMonth: string,
  paidMeta?: {
    payslipNo: string
    paidAt: string
    paymentMode: PayrollCalculation["paymentMode"]
    accountName: string
    expenseNo: string
    utrNumber?: string
    gatewayPayoutId?: string
    payoutChannel?: PayrollCalculation["payoutChannel"]
    payoutStatus?: PayrollCalculation["payoutStatus"]
    chequeNo?: string
    recipientSummary?: string
  },
  shiftPolicy: ShiftPolicy = DEFAULT_SHIFT_POLICY,
  holidays: OrgHoliday[] = []
): PayrollCalculation {
  const STANDARD_WORKING_DAYS = 26
  const holidayMap = new Map(holidays.map((h) => [h.date, h]))

  let presentDays = 0
  let lateMarks = 0
  let paidLeaves = 0
  let unpaidLeaves = 0
  let totalWorkedHours = 0
  let overtimeHours = 0
  let holidayWorkDays = 0
  let holidayBonusPay = 0

  const effectiveHourlyRate =
    staff.payBasis === "hourly"
      ? staff.hourlyRate
      : staff.baseSalary / (STANDARD_WORKING_DAYS * shiftPolicy.fullDayHours)
  const perDayRate =
    staff.payBasis === "monthly"
      ? staff.baseSalary / STANDARD_WORKING_DAYS
      : staff.hourlyRate * shiftPolicy.fullDayHours

  for (const log of monthLogs) {
    const hrs = log.workedHours || 0
    totalWorkedHours += hrs
    if (log.isLate) lateMarks += 1

    const holiday = holidayMap.get(log.date)
    const dayOt =
      hrs > shiftPolicy.fullDayHours
        ? Math.round((hrs - shiftPolicy.fullDayHours) * 100) / 100
        : 0
    overtimeHours += dayOt

    // Worked on a Paid Public Holiday -> earns Holiday Bonus (e.g. extra 1.0x on top of base for 2.0x total)
    if (holiday && holiday.isPaid && hrs >= shiftPolicy.halfDayHours) {
      holidayWorkDays += 1
      holidayBonusPay += perDayRate * Math.max(0, holiday.holidayWorkMultiplier - 1)
    }

    if (log.status === "present" || log.status === "late") presentDays += 1
    else if (log.status === "half_day") {
      presentDays += 0.5
      unpaidLeaves += 0.5
    } else if (log.status === "leave" || log.status === "holiday") {
      paidLeaves += 1
    } else if (log.status === "unpaid_leave" || log.status === "absent") {
      // Never deduct for an official paid holiday!
      if (!holiday || !holiday.isPaid) {
        unpaidLeaves += 1
      }
    }
  }

  totalWorkedHours = Math.round(totalWorkedHours * 100) / 100
  overtimeHours = Math.round(overtimeHours * 100) / 100
  holidayBonusPay = Math.round(holidayBonusPay * 100) / 100

  let grossPay = 0
  let overtimePay = 0
  let deductions = 0

  if (staff.payBasis === "hourly") {
    const regularHours = Math.max(0, totalWorkedHours - overtimeHours)
    overtimePay = Math.round(overtimeHours * staff.hourlyRate * shiftPolicy.overtimeMultiplier * 100) / 100
    grossPay = Math.round((regularHours * staff.hourlyRate + overtimePay + holidayBonusPay) * 100) / 100
    deductions = 0
  } else {
    overtimePay = Math.round(overtimeHours * effectiveHourlyRate * shiftPolicy.overtimeMultiplier * 100) / 100
    grossPay = Math.round((staff.baseSalary + overtimePay + holidayBonusPay) * 100) / 100
    deductions = Math.round(unpaidLeaves * perDayRate * 100) / 100
  }

  const netPay = Math.max(0, Math.round((grossPay - deductions) * 100) / 100)

  return {
    memberId: staff.id,
    staffName: staff.name,
    designation: staff.designation,
    role: staff.role,
    payrollMonth,
    payBasis: staff.payBasis,
    baseSalary: staff.baseSalary,
    hourlyRate: staff.hourlyRate,
    presentDays,
    lateMarks,
    paidLeaves,
    unpaidLeaves,
    totalWorkedHours,
    overtimeHours,
    overtimePay,
    holidayWorkDays,
    holidayBonusPay,
    grossPay,
    deductions,
    netPay,
    status: paidMeta ? "paid" : "pending",
    ...paidMeta,
  }
}
