import { setRequestLocale } from "next-intl/server";
import { AppTabBar } from "@/components/app/app-tabbar";
import { AppTopBar } from "@/components/app/app-topbar";
import { SidebarDrawerProvider } from "@/components/app/sidebar-drawer-context";

export default async function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <SidebarDrawerProvider>
      <div className="flex min-h-dvh flex-col bg-background">
        <AppTopBar />
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
        <AppTabBar />
      </div>
    </SidebarDrawerProvider>
  );
}
