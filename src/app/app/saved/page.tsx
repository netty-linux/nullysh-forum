import { NeonPreviewFeed } from "@/components/neon-preview-feed";
import { isNeonPreview } from "@/lib/neon-preview";
import LegacyView from "./legacy-page";

export default function SavedPostsPage() {
  return isNeonPreview() ? <NeonPreviewFeed savedOnly /> : <LegacyView />;
}
