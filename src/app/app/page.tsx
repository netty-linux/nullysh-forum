import { NeonPreviewFeed } from "@/components/neon-preview-feed";
import { isHostedNeon, isNeonPreview } from "@/lib/neon-preview";
import FeedPage from "./feed-page";

export default async function AppPage({ searchParams }: {
  searchParams: Promise<{ view?: string | string[]; notification?: string | string[]; post?: string | string[] }>;
}) {
  if (!isNeonPreview()) return <FeedPage />;
  const { view, notification, post } = await searchParams;
  if (typeof notification === "string") return <NeonPreviewFeed notificationId={notification} />;
  if (isHostedNeon() && typeof post === "string") return <NeonPreviewFeed postId={post} />;
  return <NeonPreviewFeed followingOnly={view === "following"} />;
}
