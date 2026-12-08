import { ForumAccess } from "@/components/forum-access";
import { isNeonPreview } from "@/lib/neon-preview";

export default function LoginPage() {
  return <ForumAccess mode="login" neonPreview={isNeonPreview()} />;
}
