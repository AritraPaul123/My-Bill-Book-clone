import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) {
    // Allow local dev testing when CRON_SECRET isn't set, block in production
    return process.env.NODE_ENV !== "production"
  }
  const authHeader = request.headers.get("authorization") ?? ""
  return authHeader === `Bearer ${secret}`
}

async function runScheduledBackup() {
  const supabase = await createClient()

  // Fetch all enabled org backup schedules that are due
  const { data: schedules, error: schedErr } = await supabase
    .from("backup_schedules")
    .select("org_id, frequency, retention_days, next_backup_at")
    .eq("enabled", true)

  if (schedErr) {
    return NextResponse.json(
      {
        ok: true,
        mode: "fallback",
        message: "Backup schedules table not yet initialized — run migration 016_data_safety_soft_deletes_backups.sql.",
        detail: schedErr.message,
      },
      { status: 200 }
    )
  }

  const results: Array<{ orgId: string; status: string; snapshotId?: string; error?: string }> = []
  const now = new Date()

  for (const sched of schedules ?? []) {
    const nextDue = sched.next_backup_at ? new Date(sched.next_backup_at) : null
    if (nextDue && nextDue > now) {
      results.push({ orgId: sched.org_id, status: "skipped_not_due" })
      continue
    }

    const { data: snap, error: snapErr } = await supabase.rpc(
      "create_org_backup_snapshot",
      {
        p_org_id: sched.org_id,
        p_trigger_type: "scheduled",
        p_label: `Automated ${sched.frequency} backup`,
      }
    )

    if (snapErr) {
      results.push({ orgId: sched.org_id, status: "failed", error: snapErr.message })
    } else {
      const snapshotId =
        snap && typeof snap === "object" && "id" in snap
          ? String((snap as { id: string }).id)
          : undefined
      results.push({ orgId: sched.org_id, status: "created", snapshotId })
    }
  }

  // Purge expired backup snapshots past their configured retention_days
  const { error: purgeErr } = await supabase
    .from("backup_snapshots")
    .delete()
    .lt("expires_at", now.toISOString())

  return NextResponse.json({
    ok: true,
    ranAt: now.toISOString(),
    processedOrgs: results.length,
    expiredCleanupOk: !purgeErr,
    results,
  })
}

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized cron invocation" }, { status: 401 })
  }
  return runScheduledBackup()
}

export async function POST(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized cron invocation" }, { status: 401 })
  }
  return runScheduledBackup()
}
