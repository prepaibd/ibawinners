import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", {
  variants: {
    tone: {
      primary: "bg-primary-tint text-primary",
      secondary: "bg-secondary-tint text-secondary",
      accent: "bg-accent-tint text-warning",
      success: "bg-success-tint text-success",
      error: "bg-error-tint text-error",
      neutral: "bg-surface-2 text-muted",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({
  className,
  tone,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
