import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isHostedNeon } from "@/lib/neon-preview";
import { withHostedNeon } from "@/lib/server/neon/runtime";
import LegacyProfile from "./legacy-profile";

export default async function ProfilePage() {
  if (!isHostedNeon()) return <LegacyProfile />;
  const requestHeaders = await headers();
  const account = await withHostedNeon(({ viewer }) => viewer(requestHeaders));
  if (!account) redirect("/login");
  redirect("/app/u/" + encodeURIComponent(account.id));
}
