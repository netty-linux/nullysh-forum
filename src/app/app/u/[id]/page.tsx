import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { HostedProfileMedia } from "@/components/hosted-profile-media";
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
    const posts: { id: string; title: string; gifUrl?: string | null; imageUrl?: string | null }[] =
      await readFeed(pool, account.id, false, false, { authorId: id });
    return <main className="app-page mx-auto max-w-[var(--feed-max)] px-[var(--space-4)] py-[var(--space-6)]">
      <Link href="/app/populares" className="underline">Voltar para Explorar</Link>
      <HostedProfileMedia name={profile.name} username={profile.username} bio={profile.bio} editable={id === account.id}
        avatar={profile.has_avatar ? hostedMediaUrl(profile.id, "avatar") : profile.image}
        banner={profile.has_banner ? hostedMediaUrl(profile.id, "banner") : null} />
      <h2 className="text-[var(--text-20)] font-semibold">Publicações</h2>
      {posts.length === 0 ? <p className="text-[var(--text-secondary)]">Nenhuma publicação disponível.</p> : (
        <ul className="my-[var(--space-3)]">
          {posts.map((post) => <li key={post.id} className="border-b py-[var(--space-3)]">
            <Link href={"/app?post=" + encodeURIComponent(post.id)} className="break-words hover:underline">
              {post.title || (post.gifUrl ? "Publicação com GIF" : post.imageUrl ? "Publicação com imagem" : "Abrir publicação")}
            </Link>
          </li>)}
        </ul>
      )}
    </main>;
  });
}
