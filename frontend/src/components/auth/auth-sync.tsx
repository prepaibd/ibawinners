"use client";
import { useEffect } from "react";
import { USE_REAL_AUTH, fetchSession } from "@/lib/api/auth";
import { actions, markAuthChecked } from "@/lib/store/app-store";

/** With real auth enabled, the server session (cookies) is the source of truth for `user`. */
export function AuthSync() {
  useEffect(() => {
    if (!USE_REAL_AUTH) return;
    fetchSession()
      .then((user) => actions.setUser(user))
      .catch(() => {
        /* backend unreachable: keep whatever is in the store */
      })
      .finally(markAuthChecked);
  }, []);
  return null;
}
