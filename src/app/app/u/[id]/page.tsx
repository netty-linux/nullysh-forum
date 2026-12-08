import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { HostedProfileMedia } from "@/components/hosted-profile-media";
import { Avatar } from "@/components/ui/avatar";
import { isHostedNeon } from "@/lib/neon-preview";
import { hostedMediaUrl } from "@/lib/server/neon/profile-media";
import { readPublicProfiles } from "@/lib/server/neon/profile";
import { withHostedNeon } from "@/lib/server/neon/runtime";
import { readFeed } from "@/lib/server/neon/feed.mjs";
import LegacyProfile from "./legacy-profile";

export default async function ProfilePage({ params }: { params: Promise<{ id: string }> }) {
  if (!isHostedNeon()) return <LegacyProfile />;
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) notFound();
  const requestHeaders = await headers();
  return withHostedNeon(async ({ pool, viewer }) => {
    const account = await viewer(requestHeaders);
    if (!account) redirect("/login");
    const [profile] = await readPublicProfiles(pool, account.id, id);
    if (!profile) notFound();
    const posts: { id: string; title: string }[] = await readFeed(pool, account.id, false, false, { authorId: id });
    return <main className="app-page mx-auto max-w-[var(--feed-max)] px-[var(--space-4)] py-[var(--space-6)]">
      <Link href="/app/populares" className="underline">Voltar para Explorar</Link>
      <section className="organic-surface mt-[var(--space-4)] overflow-hidden">
      <div className="organic-profile-cover relative aspect-[3/1] bg-[var(--surface-elevated)]">
      {profile.has_banner ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={hostedMediaUrl(profile.id, "banner")} alt="Capa do perfil" className="h-full w-full object-cover" />
      ) : <span className="flex h-full items-center justify-center text-[var(--text-13)] text-[var(--text-tertiary)]">Sem banner</span>}
      </div>
      <header className="relative space-y-[var(--space-2)] px-[var(--space-5)] pb-[var(--space-5)]">
        <div className="relative -mt-[var(--space-6)] mb-[var(--space-3)] inline-flex rounded-[var(--radius-full)] bg-[var(--surface)] p-[var(--space-1)]">
        <Avatar name={profile.name} src={profile.has_avatar ? hostedMediaUrl(profile.id, "avatar") : profile.image} size="2xl" />
        </div>
        <h1 className="font-display text-[var(--text-32)] font-semibold">{profile.name}</h1>
        {profile.username && <p className="text-[var(--text-secondary)]">@{profile.username}</p>}
        {profile.bio && <p className="whitespace-pre-wrap break-words">{profile.bio}</p>}
        {id === account.id && <Link href="/app/settings/conta" className="underline">Editar perfil</Link>}
      </header>
      </section>
      {id === account.id && <HostedProfileMedia
        avatar={profile.has_avatar ? hostedMediaUrl(profile.id, "avatar") : profile.image}
        banner={profile.has_banner ? hostedMediaUrl(profile.id, "banner") : null} />}
      <h2 className="text-[var(--text-20)] font-semibold">Publicações</h2>
      {posts.length === 0 ? <p className="text-[var(--text-secondary)]">Nenhuma publicação disponível.</p> : (
        <ul className="my-[var(--space-3)]">
          {posts.map((post) => <li key={post.id} className="border-b py-[var(--space-3)]">
            <Link href={"/app?post=" + encodeURIComponent(post.id)} className="break-words hover:underline">{post.title}</Link>
          </li>)}
        </ul>
      )}
    </main>;
  });
}
