import { CardGridSkeleton, Skeleton, TableSkeleton } from "@/components/ui/skeleton"

export default function ReportsLoading() {
  return (
    <div className="space-y-6 py-2">
      <div className="flex flex-col sm:flex-row justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36" />
      </div>
      <CardGridSkeleton count={4} />
      <Skeleton className="h-64 w-full rounded-xl" />
      <TableSkeleton columns={6} rows={5} />
    </div>
  )
}
