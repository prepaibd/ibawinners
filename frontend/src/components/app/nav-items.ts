import {
  BarChart3,
  Bookmark,
  BookOpen,
  FileText,
  LayoutDashboard,
  Sparkles,
  Target,
  UserRound,
} from "lucide-react";

/** `mobile: false` = left out of the 5-slot phone tab bar (reachable from top bar / user menu). */
export const primaryNav = [
  { href: "/dashboard", key: "dashboard", mobileKey: "dashboard", Icon: LayoutDashboard, mobile: true },
  { href: "/papers", key: "papers", mobileKey: "papersShort", Icon: FileText, mobile: true },
  { href: "/practice", key: "practice", mobileKey: "practice", Icon: Target, mobile: true },
  { href: "/study", key: "study", mobileKey: "study", Icon: BookOpen, mobile: true },
  { href: "/tutor", key: "tutor", mobileKey: "tutor", Icon: Sparkles, mobile: true },
  { href: "/progress", key: "progress", mobileKey: "progress", Icon: BarChart3, mobile: false },
] as const;

export const secondaryNav = [
  { href: "/saved", key: "saved", Icon: Bookmark },
  { href: "/profile", key: "profile", Icon: UserRound },
] as const;

export const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(href + "/");

export function drawerLabelForPath(pathname: string): string {
  if (isActive(pathname, "/papers")) return "Papers";
  if (isActive(pathname, "/study")) return "Syllabus";
  if (isActive(pathname, "/tutor")) return "Chats";
  if (isActive(pathname, "/practice")) return "Modes";
  if (isActive(pathname, "/progress")) return "Filters";
  if (isActive(pathname, "/saved")) return "Collections";
  if (isActive(pathname, "/profile")) return "Settings";
  if (isActive(pathname, "/results")) return "Navigator";
  if (isActive(pathname, "/admin")) return "Admin";
  return "Snapshot";
}
