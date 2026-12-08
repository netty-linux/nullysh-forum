import ExplorePage, { ExploreScreen } from "./explore-screen";
import { isHostedNeon } from "@/lib/neon-preview";
import { withHostedNeon } from "@/lib/server/neon/runtime";
import { filterHidden, readPrivacy } from "@/lib/server/neon/profile-privacy";
import { readOwnPreferences, readPublicProfiles } from "@/lib/server/neon/profile";
import { readDiscoveryPosts } from "@/lib/server/neon/feed.mjs";
import type { Post } from "@/lib/types";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

export default async function Page() {
  if (!isHostedNeon()) return <ExplorePage />;
  const requestHeaders = await headers();
  return withHostedNeon(async ({ pool, viewer }) => {
    const user = await viewer(requestHeaders);
    if (!user) redirect("/login");
    const [rows, people, settings, privacy] = await Promise.all([readDiscoveryPosts(pool, user.id), readPublicProfiles(pool, user.id), readOwnPreferences(pool, user.id), readPrivacy(pool, user.id)]);
    const posts: Post[] = rows.map((row) => ({
      id: row.id,
      authorId: row.authorId,
      authorName: row.authorName,
      authorAvatar: row.authorName.trim().slice(0, 1),
      content: row.content,
      type: "discussion",
      likes: row.likes,
      dislikes: 0,
      comments: row.comments,
      likedBy: [],
      dislikedBy: [],
      savedBy: [],
      createdAt: new Date(row.createdAt).toISOString(),
      vipOnly: false,
    }));
    return <ExploreScreen key={user.id} userId={user.id} hostedPosts={filterHidden(posts.map((post) => ({ ...post, title: post.content })), privacy.words)} hostedLanguages={settings.exploreLanguages} hostedPeople={people.map(({ id, name, username, bio }) => ({ id, name, username, bio }))} canReadVip={false} isAdmin={false} />;
  });
}
