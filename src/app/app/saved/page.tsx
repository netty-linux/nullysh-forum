import { NeonPreviewFeed } from "@/components/neon-preview-feed";
import { isNeonPreview } from "@/lib/neon-preview";
import { FORUM_FEATURES } from "@/lib/forum-features";
import { redirect } from "next/navigation";
import LegacyView from "./legacy-view";

export default function SavedPostsPage() {
  if (isNeonPreview()) return <NeonPreviewFeed savedOnly />;
  if (!FORUM_FEATURES.savedPosts) redirect("/app");
  return <LegacyView />;
}
