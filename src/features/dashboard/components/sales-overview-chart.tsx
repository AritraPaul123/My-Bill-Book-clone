"use client"

import * as React from "react"
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts"
import { BarChart3, LineChart as LineChartIcon, Calendar } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatINR } from "@/lib/utils"
import type { DateRangePreset, SalesChartPoint } from "../types"

const DATE_PRESETS: { value: DateRangePreset; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "last_90_days", label: "Last 90 Days" },
  { value: "last_180_days", label: "Last 180 Days" },
  { value: "last_3_months", label: "Last 3 Months" },
  { value: "last_6_months", label: "Last 6 Months" },
  { value: "last_1_year", label: "Last 1 Year" },
]

interface SalesOverviewChartProps {
  data: SalesChartPoint[]
  preset: DateRangePreset
  onPresetChange: (preset: DateRangePreset) => void
  customStart: string
  customEnd: string
  onCustomRangeChange: (start: string, end: string) => void
  loading?: boolean
}

export function SalesOverviewChart({
  data,
  preset,
  onPresetChange,
  customStart,
  customEnd,
  onCustomRangeChange,
  loading = false,
}: SalesOverviewChartProps) {
  const [chartType, setChartType] = React.useState<"bar" | "line">("bar")

  const periodSalesTotal = data.reduce((s, d) => s + d.sales, 0)
  const periodPurchaseTotal = data.reduce((s, d) => s + d.purchases, 0)

  const formatCompactINR = (val: number) => {
    if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`
    if (val >= 1000) return `₹${(val / 1000).toFixed(0)}K`
    return `₹${val}`
  }

  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
      {/* Header + Chart Type Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Sales Overview</h2>
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground mt-0.5">
            <span>
              Sales:{" "}
              <strong className="text-blue-600 tabular-nums">
                {formatINR(periodSalesTotal, { showDecimals: false })}
              </strong>
            </span>
            <span>
              Purchases:{" "}
              <strong className="text-amber-600 tabular-nums">
                {formatINR(periodPurchaseTotal, { showDecimals: false })}
              </strong>
            </span>
          </div>
        </div>

        {/* Line / Bar Toggle */}
        <div className="inline-flex items-center rounded-lg bg-muted p-1 self-start">
          <button
            type="button"
            onClick={() => setChartType("bar")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              chartType === "bar"
                ? "bg-background shadow-sm text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" /> Bar
          </button>
          <button
            type="button"
            onClick={() => setChartType("line")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              chartType === "line"
                ? "bg-background shadow-sm text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <LineChartIcon className="h-3.5 w-3.5" /> Line
          </button>
        </div>
      </div>

      {/* Preset Date Filter Pills + Custom Range Picker */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onPresetChange(p.value)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                preset === p.value
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted/80 text-muted-foreground hover:text-foreground"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 text-muted-foreground font-medium">
            <Calendar className="h-3.5 w-3.5" /> Custom Range:
          </span>
          <input
            type="date"
            value={customStart}
            onChange={(e) => {
              onCustomRangeChange(e.target.value, customEnd)
              onPresetChange("custom")
            }}
            className="h-7 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <span className="text-muted-foreground">to</span>
          <input
            type="date"
            value={customEnd}
            onChange={(e) => {
              onCustomRangeChange(customStart, e.target.value)
              onPresetChange("custom")
            }}
            className="h-7 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
          />
          {preset === "custom" && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => onPresetChange("monthly")}
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Recharts Container */}
      <div className="h-[300px] w-full pt-2">
        {loading ? (
          <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
            Loading chart data…
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {chartType === "bar" ? (
              <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={formatCompactINR} tick={{ fontSize: 11 }} width={64} />
                <Tooltip
                  formatter={(value) => formatINR(Number(value ?? 0), { showDecimals: false })}
                  contentStyle={{
                    borderRadius: "8px",
                    fontSize: "12px",
                    border: "1px solid var(--border)",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="sales" name="Sales" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="purchases" name="Purchases" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            ) : (
              <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={formatCompactINR} tick={{ fontSize: 11 }} width={64} />
                <Tooltip
                  formatter={(value) => formatINR(Number(value ?? 0), { showDecimals: false })}
                  contentStyle={{
                    borderRadius: "8px",
                    fontSize: "12px",
                    border: "1px solid var(--border)",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Line
                  type="monotone"
                  dataKey="sales"
                  name="Sales"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="purchases"
                  name="Purchases"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
