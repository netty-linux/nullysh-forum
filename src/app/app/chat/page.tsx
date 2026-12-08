import { FORUM_FEATURES } from "@/lib/forum-features";
import { redirect } from "next/navigation";
import LegacyView from "./legacy-view";

export default function ChatPage() {
  if (!FORUM_FEATURES.chat) redirect("/app");
  return <LegacyView />;
}
