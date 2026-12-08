import { EmptyState } from "@/components/empty-state";
import { Logo } from "@/components/logo";
import { NeonPreviewComposer } from "@/components/neon-preview-composer";
import { NeonPreviewFeedList, type PreviewFeedPost } from "@/components/neon-preview-feed-list";
import { NeonPreviewNotifications, type PreviewNotification } from "@/components/neon-preview-notifications";
import { NeonPreviewSignOut } from "@/components/neon-preview-sign-out";
import { Avatar } from "@/components/ui/avatar";
import Link from "next/link";
import { isHostedNeon, isNeonProduction } from "@/lib/neon-preview";
import { readHostedNeonFeed } from "@/lib/server/neon/runtime";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { UserPublic } from "@/lib/types";

type PreviewFeed = {
  user?: UserPublic;
  firstName: string;
  postLimit: number;
  notifications: PreviewNotification[];
  unreadCount: number;
  profileName?: string;
  posts: PreviewFeedPost[];
};

export async function NeonPreviewFeed({ savedOnly = false, followingOnly = false, notificationId, postId }: { savedOnly?: boolean; followingOnly?: boolean; notificationId?: string; postId?: string }) {
  const requestHeaders = await headers();
  const url = new URL("http://127.0.0.1:3102/__neon-preview/feed");
  if (savedOnly) url.searchParams.set("view", "saved");
  if (followingOnly) url.searchParams.set("view", "following");
  if (notificationId !== undefined) url.searchParams.set("notification", notificationId);
  if (postId !== undefined) url.searchParams.set("post", postId);
  const staging = isHostedNeon();
  const result = staging ? await readHostedNeonFeed(requestHeaders, url.searchParams) : null;
  const response = staging ? null : await fetch(url, {
    cache: "no-store",
    headers: {
      cookie: requestHeaders.get("cookie") ?? "",
      "x-nullysh-preview-token": process.env.NULLYSH_NEON_PREVIEW_TOKEN ?? "",
    },
  });

  const status = result?.status ?? response?.status;
  if (status === 401) redirect("/login");
  if (status === 404 && (notificationId !== undefined || postId !== undefined)) {
    return <EmptyState icon={<Avatar name="Nullysh Sandbox" size="sm" />} title="Destino indisponível" action={<Link href="/app" className="underline">Voltar ao feed</Link>} />;
  }
  if (status !== 200) throw new Error("Não foi possível carregar o feed de teste.");
  const data: PreviewFeed = result?.status === 200 ? result.feed : await response?.json();
  const { firstName, postLimit, posts, notifications, unreadCount, profileName } = data;
  const showingDestination = notificationId !== undefined || postId !== undefined;

  if (staging) return (
    <main className="app-page mx-auto w-full max-w-2xl px-[var(--space-4)] pb-[var(--space-4)] pt-[var(--space-4)] sm:px-[var(--space-5)] md:py-[var(--space-6)]">
      <div className="mb-[var(--space-4)]">
        <h1 className="font-display text-[var(--text-24)] font-semibold tracking-tight text-[var(--text-primary)] md:text-[var(--text-32)]">
          {profileName ?? (showingDestination ? "Publicação" : savedOnly ? "Salvos" : "Sua Liberdade")}
        </h1>
        <p className="mt-[var(--space-2)] text-[var(--text-14)] text-[var(--text-secondary)]">
          {showingDestination ? <Link href="/app" className="underline">Voltar ao feed</Link> : savedOnly ? "Publicações salvas nesta conta." : <>Olá, <span className="font-semibold text-[var(--text-primary)]">{data.user?.name.split(/\s+/)[0] ?? firstName}</span>. O que está rolando?</>}
        </p>
      </div>
      {!savedOnly && !showingDestination && <div className="hidden md:block"><NeonPreviewComposer firstName={firstName} postLimit={postLimit} user={data.user} /></div>}
      {!savedOnly && !showingDestination && <nav aria-label="Escolher feed" className="mb-[var(--space-3)] flex items-center gap-[var(--space-2)]">
        {[{ href: "/app?view=all", label: "Para você", active: !followingOnly }, { href: "/app?view=following", label: "Seguindo", active: followingOnly }].map(({ href, label, active }) => <Link key={href} href={href} scroll={false} aria-current={active ? "page" : undefined}
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] px-[var(--space-4)] text-[var(--text-14)] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] aria-[current=page]:border-transparent aria-[current=page]:bg-[var(--text-primary)] aria-[current=page]:text-[var(--surface)]">{label}</Link>)}
      </nav>}
      <NeonPreviewFeedList key={notificationId ?? postId ?? (savedOnly ? "saved" : followingOnly ? "following" : "all")} polling posts={posts} savedOnly={savedOnly} followingOnly={followingOnly} notificationId={notificationId} postId={postId} profileName={profileName} />
    </main>
  );

  return (
    <div className="organic-shell min-h-dvh">
      <header className="organic-header relative flex items-center justify-between gap-[var(--space-4)] border-b px-[var(--space-5)] py-[var(--space-3)]">
        <Logo href="/app" size="sm" />
        <nav aria-label="Navegação do feed" className="flex flex-wrap items-center gap-[var(--space-2)]">
          <Link
            href={savedOnly ? "/app" : "/app/saved"}
            className="inline-flex min-h-10 items-center rounded-full px-[var(--space-3)] text-[var(--text-14)] font-medium hover:bg-[var(--surface)] active:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            {savedOnly ? "Voltar ao feed" : "Salvos"}
          </Link>
          {staging && <Link href="/app/populares" className="inline-flex min-h-10 items-center rounded-full px-[var(--space-3)] text-[var(--text-14)] font-medium hover:bg-[var(--surface)]">Explorar</Link>}
          {staging && <Link href="/app/settings" className="inline-flex min-h-10 items-center rounded-full px-[var(--space-3)] text-[var(--text-14)] font-medium hover:bg-[var(--surface)]">Configurações</Link>}
          <NeonPreviewNotifications polling={staging} notifications={notifications} unreadCount={unreadCount} />
          <NeonPreviewSignOut />
        </nav>
      </header>
      <main className="app-page mx-auto max-w-[var(--feed-max)] px-[var(--space-4)] py-[var(--space-6)] md:py-[var(--space-7)]">
        <h1 className="font-display text-[var(--text-32)] font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
          {profileName ?? (showingDestination ? "Publicação" : savedOnly ? "Salvos" : "Sua Liberdade")}
        </h1>
        <p className="mb-[var(--space-5)] mt-[var(--space-2)] text-[var(--text-14)] text-[var(--text-secondary)]">
          {showingDestination ? <Link href="/app" className="underline">Voltar ao feed</Link> : savedOnly ? "Publicações salvas nesta conta." : isNeonProduction() ? `Olá, ${firstName}.` : `Olá, ${firstName}. Você está no feed de teste.`}
        </p>
        {!savedOnly && !showingDestination && <NeonPreviewComposer firstName={firstName} postLimit={postLimit} />}
        {!savedOnly && !showingDestination && (
          <nav aria-label="Tipo de feed" className="my-[var(--space-3)] flex gap-[var(--space-2)]">
            {[{ href: "/app?view=all", label: "Para você", active: !followingOnly }, { href: "/app?view=following", label: "Seguindo", active: followingOnly }].map(({ href, label, active }) => (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className="inline-flex min-h-10 items-center rounded-full border border-[var(--border)] px-[var(--space-3)] text-[var(--text-14)] font-medium hover:bg-[var(--surface)] active:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] aria-[current=page]:bg-[var(--accent)] aria-[current=page]:text-[var(--accent-fg)]"
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
        <NeonPreviewFeedList
          key={notificationId ?? postId ?? (savedOnly ? "saved" : followingOnly ? "following" : "all")}
          polling={staging}
          posts={posts}
          savedOnly={savedOnly}
          followingOnly={followingOnly}
          notificationId={notificationId}
          postId={postId}
          profileName={profileName}
        />
      </main>
    </div>
  );
}
