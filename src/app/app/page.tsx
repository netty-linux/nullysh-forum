import { NeonPreviewFeed } from "@/components/neon-preview-feed";
import { isHostedNeon, isNeonPreview } from "@/lib/neon-preview";
import FeedPage from "./feed-page";
import { headers } from "next/headers";
import { withHostedNeon } from "@/lib/server/neon/runtime";
import { readOwnPreferences } from "@/lib/server/neon/profile";

export default async function AppPage({ searchParams }: {
  searchParams: Promise<{ view?: string | string[]; notification?: string | string[]; post?: string | string[] }>;
}) {
  if (!isNeonPreview()) return <FeedPage />;
  const { view, notification, post } = await searchParams;
  if (typeof notification === "string") return <NeonPreviewFeed notificationId={notification} />;
  if (isHostedNeon() && typeof post === "string") return <NeonPreviewFeed postId={post} />;
  if (isHostedNeon() && view === undefined) {
    const requestHeaders = await headers();
    const settings = await withHostedNeon(async ({ pool, viewer }) => {
      const account = await viewer(requestHeaders);
      return account ? readOwnPreferences(pool, account.id) : undefined;
    });
    return <NeonPreviewFeed followingOnly={settings?.defaultFeed === "following"} />;
  }
  return <NeonPreviewFeed followingOnly={view === "following"} />;
}
