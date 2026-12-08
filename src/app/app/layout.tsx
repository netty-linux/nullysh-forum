import { isNeonPreview, isNeonProduction } from "@/lib/neon-preview";
import { PostPublishIsland } from "@/components/ui/post-publish-island";
import { AppDock } from "@/components/app-dock";
import { AuthGuard } from "@/components/auth-guard";
import { ComposeFab } from "@/components/compose-fab";
import { Logo } from "@/components/logo";
import { NotificationsCenter } from "@/components/notifications-center";
import { PageTransition } from "@/components/page-transition";
import { withHostedNeon } from "@/lib/server/neon/runtime";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (isNeonProduction()) {
    const requestHeaders = await headers();
    const user = await withHostedNeon(({ viewer }) => viewer(requestHeaders));
    if (!user) redirect("/login");
    return children;
  }
  if (isNeonPreview()) return children;

  return (
    <AuthGuard>
      <div className="organic-shell flex min-h-[100dvh] min-w-0 flex-col">
        <header className="organic-header sticky top-0 z-30 flex h-14 items-center border-b forum-hairline px-4 lg:hidden">
          <Logo href="/app" size="sm" className="font-display" showWordmark={false} />
          <span className="ml-2.5 font-display text-sm font-semibold">Nullysh Forum</span>
        </header>
        <div className="fixed right-3 top-2.5 z-40 lg:right-5 lg:top-4">
          <NotificationsCenter />
        </div>
        <main className="flex min-h-0 flex-1 flex-col pb-[calc(var(--space-8)+var(--space-5)+env(safe-area-inset-bottom))]">
          <PageTransition>{children}</PageTransition>
        </main>
        <PostPublishIsland />
        <AppDock />
        <ComposeFab hideTrigger />
      </div>
    </AuthGuard>
  );
}
