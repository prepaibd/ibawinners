import { BarChart3, Bookmark, BookOpen, FileText, LayoutDashboard, Target, UserRound } from "lucide-react";

export const primaryNav = [
  { href: "/dashboard", key: "dashboard", Icon: LayoutDashboard },
  { href: "/papers", key: "papers", Icon: FileText },
  { href: "/practice", key: "practice", Icon: Target },
  { href: "/study", key: "study", Icon: BookOpen },
  { href: "/progress", key: "progress", Icon: BarChart3 },
] as const;

export const secondaryNav = [
  { href: "/saved", key: "saved", Icon: Bookmark },
  { href: "/profile", key: "profile", Icon: UserRound },
] as const;

export const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");
