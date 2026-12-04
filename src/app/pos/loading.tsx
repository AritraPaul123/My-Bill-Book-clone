import { Skeleton } from "@/components/ui/skeleton"

export default function PosLoading() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 py-2">
      <div className="lg:col-span-8 space-y-4">
        <Skeleton className="h-11 w-full rounded-xl" />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {Array.from({ length: 9 }).map((_, idx) => (
            <Skeleton key={idx} className="h-28 rounded-xl" />
          ))}
        </div>
      </div>
      <div className="lg:col-span-4">
        <Skeleton className="h-[520px] w-full rounded-xl" />
      </div>
    </div>
  )
}
