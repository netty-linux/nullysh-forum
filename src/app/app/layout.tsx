import { isNeonPreview } from "@/lib/neon-preview";
import LegacyLayout from "./legacy-layout";
import { NeonFeedLayout } from "./neon-feed-layout";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return isNeonPreview()
    ? <NeonFeedLayout>{children}</NeonFeedLayout>
    : <LegacyLayout>{children}</LegacyLayout>;
}
