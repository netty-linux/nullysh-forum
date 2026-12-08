import { ForumAccess } from "@/components/forum-access";
import { isNeonPreview } from "@/lib/neon-preview";

export default function RegisterPage() {
  return <ForumAccess mode="register" neonPreview={isNeonPreview()} />;
}
