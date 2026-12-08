import { NeonPreviewFeed } from "@/components/neon-preview-feed";
import { isNeonPreview } from "@/lib/neon-preview";
import FeedPage from "./legacy-page";

export default async function AppPage({ searchParams }: { searchParams: Promise<{ view?: string | string[]; notification?: string | string[] }> }) {
  if (!isNeonPreview()) return <FeedPage />;
  const { view, notification } = await searchParams;
  if (typeof notification === "string") return <NeonPreviewFeed notificationId={notification} />;
  return <NeonPreviewFeed followingOnly={view === "following"} />;
}
