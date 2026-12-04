"use client"

import * as React from "react"
import { Calendar, Download, FileSpreadsheet, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { ReportDatePreset } from "../types"

const DATE_PRESETS: { value: ReportDatePreset; label: string }[] = [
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

interface ReportToolbarProps {
  preset: ReportDatePreset
  onPresetChange: (preset: ReportDatePreset) => void
  startDate: string
  endDate: string
  onDateChange: (start: string, end: string) => void
  onExportCSV: () => void
  onExportExcel: () => void
  onExportPDF: () => void
  exportingPdf?: boolean
}

export function ReportToolbar({
  preset,
  onPresetChange,
  startDate,
  endDate,
  onDateChange,
  onExportCSV,
  onExportExcel,
  onExportPDF,
  exportingPdf = false,
}: ReportToolbarProps) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Preset Date Pills */}
        <div className="flex flex-wrap gap-1.5">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onPresetChange(p.value)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                preset === p.value
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Export Actions */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Button variant="outline" size="sm" onClick={onExportCSV} className="h-8 gap-1.5 text-xs">
            <Download className="h-3.5 w-3.5" /> CSV
          </Button>
          <Button variant="outline" size="sm" onClick={onExportExcel} className="h-8 gap-1.5 text-xs text-emerald-700 border-emerald-300 hover:bg-emerald-50">
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onExportPDF}
            disabled={exportingPdf}
            className="h-8 gap-1.5 text-xs text-red-700 border-red-300 hover:bg-red-50"
          >
            <FileText className="h-3.5 w-3.5" /> {exportingPdf ? "Exporting…" : "PDF"}
          </Button>
        </div>
      </div>

      {/* Custom Date Range */}
      <div className="flex flex-wrap items-center gap-2 text-xs pt-2 border-t">
        <span className="inline-flex items-center gap-1 text-muted-foreground font-medium">
          <Calendar className="h-3.5 w-3.5" /> Custom Range:
        </span>
        <input
          type="date"
          value={startDate}
          onChange={(e) => {
            onDateChange(e.target.value, endDate)
            onPresetChange("custom")
          }}
          className="h-7 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
        />
        <span className="text-muted-foreground">to</span>
        <input
          type="date"
          value={endDate}
          onChange={(e) => {
            onDateChange(startDate, e.target.value)
            onPresetChange("custom")
          }}
          className="h-7 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
        />
      </div>
    </div>
  )
}
