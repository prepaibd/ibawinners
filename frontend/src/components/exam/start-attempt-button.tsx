"use client";
import { Loader2 } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { startAttempt } from "@/lib/api/attempts";
import { googleLoginUrl } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { useAppState } from "@/lib/store/app-store";
import type { StartAttemptRequest } from "@/types/api";

export function StartAttemptButton({
  request,
  children,
  onError,
  ...props
}: Omit<ComponentProps<typeof Button>, "onClick" | "onError"> & {
  request: StartAttemptRequest;
  children: ReactNode;
  onError?: (message: string) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAppState((s) => s.user);
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    if (loading) return;
    if (!user) {
      window.location.href = googleLoginUrl(pathname || "/papers");
      return;
    }
    setLoading(true);
    try {
      const active = await startAttempt(request);
      router.push(`/test/${active.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          window.location.href = googleLoginUrl(pathname || "/papers");
          return;
        }
        if (err.code === "premium_required") {
          router.push("/pricing");
          return;
        }
        onError?.(err.message);
      } else {
        onError?.("Could not start the test. Please try again.");
      }
      setLoading(false);
    }
  };

  return (
    <Button {...props} onClick={() => void handleClick()} disabled={props.disabled || loading}>
      {loading && <Loader2 className="animate-spin" aria-hidden="true" />}
      {children}
    </Button>
  );
}
