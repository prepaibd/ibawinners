import { setRequestLocale } from "next-intl/server";
import { AppSidebar } from "@/components/app/app-sidebar";
import { AppTabBar } from "@/components/app/app-tabbar";
import { AppTopBar } from "@/components/app/app-topbar";

export default async function AppLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <div className="flex min-h-dvh">
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppTopBar />
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 lg:pb-12">
          {children}
        </main>
      </div>
      <AppTabBar />
    </div>
  );
}
