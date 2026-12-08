import { isNeonPreview } from "@/lib/neon-preview";
import LegacyLayout from "./legacy-layout";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return isNeonPreview() ? children : <LegacyLayout>{children}</LegacyLayout>;
}
