import { NeonGoogleAccess } from "@/components/neon-google-access";
import LegacyPage from "./legacy-page";
import { isNeonPreview } from "@/lib/neon-preview";

export default function RegisterPage() {
  return isNeonPreview() ? <NeonGoogleAccess mode="register" /> : <LegacyPage />;
}
