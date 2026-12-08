import { NeonGoogleAccess } from "@/components/neon-google-access";
import LegacyPage from "./legacy-page";
import { isNeonPreview } from "@/lib/neon-preview";

export default function LoginPage() {
  return isNeonPreview() ? <NeonGoogleAccess mode="login" /> : <LegacyPage />;
}
