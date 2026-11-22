import { BarChart3, Bookmark, BookOpen, FileText, LayoutDashboard, Sparkles, Target, UserRound } from "lucide-react";

/** `mobile: false` = left out of the 5-slot phone tab bar (reachable from Home / the user menu). */
export const primaryNav = [
  { href: "/dashboard", key: "dashboard", Icon: LayoutDashboard, mobile: true },
  { href: "/papers", key: "papers", Icon: FileText, mobile: true },
  { href: "/practice", key: "practice", Icon: Target, mobile: true },
  { href: "/study", key: "study", Icon: BookOpen, mobile: true },
  { href: "/tutor", key: "tutor", Icon: Sparkles, mobile: true },
  { href: "/progress", key: "progress", Icon: BarChart3, mobile: false },
] as const;

export const secondaryNav = [
  { href: "/saved", key: "saved", Icon: Bookmark },
  { href: "/profile", key: "profile", Icon: UserRound },
] as const;

export const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");
