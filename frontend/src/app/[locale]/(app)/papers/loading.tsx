import { Card } from "@/components/ui/card";

export function PapersGridSkeleton() {
  return (
    <div className="space-y-5 sm:space-y-6" aria-busy="true" aria-label="Loading past papers">
      {/* KPI strip skeleton */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="p-3 sm:p-4">
            <div className="h-3 w-20 animate-pulse rounded bg-surface-2" />
            <div className="mt-2 h-7 w-14 animate-pulse rounded bg-surface-2" />
            <div className="mt-1.5 h-3 w-24 animate-pulse rounded bg-surface-2" />
          </Card>
        ))}
      </div>

      {/* Filter toolbar skeleton */}
      <div className="rounded-2xl border border-border bg-surface p-3.5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="h-10 w-full animate-pulse rounded-xl bg-surface-2 sm:h-9 sm:w-64" />
          <div className="h-11 w-full animate-pulse rounded-xl bg-surface-2 sm:h-9 sm:w-64" />
        </div>
        <div className="mt-2.5 flex gap-2">
          <div className="h-8 w-24 animate-pulse rounded-full bg-surface-2" />
          <div className="h-8 w-28 animate-pulse rounded-full bg-surface-2" />
          <div className="h-8 w-24 animate-pulse rounded-full bg-surface-2" />
        </div>
      </div>

      {/* Paper cards skeleton */}
      <div className="grid gap-3.5 sm:gap-4 md:grid-cols-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i} className="p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <div className="h-5 w-12 animate-pulse rounded-full bg-surface-2" />
              <div className="h-5 w-14 animate-pulse rounded-full bg-surface-2" />
            </div>
            <div className="mt-3 h-5 w-44 animate-pulse rounded bg-surface-2" />
            <div className="mt-2 h-3.5 w-36 animate-pulse rounded bg-surface-2" />
            <div className="mt-4 h-1.5 w-full animate-pulse rounded-full bg-surface-2" />
            <div className="mt-3 flex gap-1.5">
              <div className="h-5 w-24 animate-pulse rounded-full bg-surface-2" />
              <div className="h-5 w-20 animate-pulse rounded-full bg-surface-2" />
              <div className="h-5 w-20 animate-pulse rounded-full bg-surface-2" />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function PapersLoading() {
  return (
    <div className="space-y-6">
      <div>
        <div className="h-8 w-44 animate-pulse rounded-lg bg-surface-2" />
        <div className="mt-2 h-4 w-72 max-w-full animate-pulse rounded bg-surface-2" />
      </div>
      <PapersGridSkeleton />
    </div>
  );
}
