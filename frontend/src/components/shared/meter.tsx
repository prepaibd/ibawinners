import { cn } from "@/lib/utils";

/**
 * Horizontal bar 0–100 with colour by level. `null` means "nothing to measure yet" (e.g. no
 * attempted questions) and draws an empty neutral track instead of a red 0%.
 */
export function Meter({ value, label, className }: { value: number | null; label: string; className?: string }) {
  if (value === null) {
    return (
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext="Not attempted"
        aria-label={label}
        className={cn("h-2 w-full rounded-full bg-surface-2", className)}
      />
    );
  }
  const tone = value >= 75 ? "bg-success" : value >= 50 ? "bg-primary" : value >= 30 ? "bg-accent" : "bg-error";
  return (
    <div role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label} className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-2", className)}>
      <div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.max(2, value)}%` }} />
    </div>
  );
}

export function Ring({ value, size = 120, children }: { value: number; size?: number; children?: React.ReactNode }) {
  const r = (size - 12) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="10" className="stroke-surface-2" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(100, value)) / 100)} className="stroke-primary transition-all" />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
