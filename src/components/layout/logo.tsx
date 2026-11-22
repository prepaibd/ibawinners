import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      {/* rising steps + check: progress towards a win */}
      <path d="M8 22h4v-4h4v-4h4v-4h4" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="stroke-primary-foreground" />
      <circle cx="24" cy="10" r="3" className="fill-accent" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight", className)}>
      <LogoMark />
      <span>
        IBA <span className="text-primary">Winners</span>
      </span>
    </Link>
  );
}
