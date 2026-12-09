import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { HostedProfileMedia } from "@/components/hosted-profile-media";
import { NeonPreviewFeedList, type PreviewFeedPost } from "@/components/neon-preview-feed-list";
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
    const avatar = profile.has_avatar ? hostedMediaUrl(profile.id, "avatar") : profile.image;
    const rows: (Omit<PreviewFeedPost, "createdAt" | "entryCreatedAt"> & {
      createdAt: Date;
      entryCreatedAt: Date;
    })[] = await readFeed(pool, account.id, false, false, { authorId: id });
    const posts = rows.map((post) => ({
      ...post,
      authorName: profile.name,
      authorAvatarUrl: avatar,
      createdAt: post.createdAt.toISOString(),
      entryCreatedAt: post.entryCreatedAt.toISOString(),
    }));
    return <main className="app-page mx-auto max-w-[var(--feed-max)] px-[var(--space-4)] py-[var(--space-6)]">
      <Link href="/app/populares" className="underline">Voltar para Explorar</Link>
      <HostedProfileMedia name={profile.name} username={profile.username} bio={profile.bio} editable={id === account.id}
        avatar={avatar}
        banner={profile.has_banner ? hostedMediaUrl(profile.id, "banner") : null} />
      <section className="mt-[var(--space-5)] space-y-[var(--space-3)]" aria-labelledby="profile-publications">
        <h2 id="profile-publications" className="font-display text-[var(--text-20)] font-semibold">Publicações</h2>
        <NeonPreviewFeedList key={id} posts={posts} polling={false} savedOnly={false} followingOnly={false}
          profileTimeline profileName={profile.name} />
      </section>
    </main>;
  });
}
