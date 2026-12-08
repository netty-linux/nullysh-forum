import { SettingsCenter } from "@/components/settings-center";
import { isHostedNeon } from "@/lib/neon-preview";
import { readOwnPreferences, readOwnProfile } from "@/lib/server/neon/profile";
import { withHostedNeon } from "@/lib/server/neon/runtime";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

const screens = {
  "": "overview",
  conta: "account",
  seguranca: "security",
  privacidade: "privacy",
  notificacoes: "notifications",
  preferencias: "preferences",
  dados: "data",
  "conta/bio": "bio",
  "conta/nome": "name",
  "conta/usuario": "username",
  "conta/email": "email",
  "seguranca/senha": "password",
} as const;

export default async function SettingsPage({ params }: {
  params: Promise<{ section?: string[] }>;
}) {
  const path = (await params).section?.join("/") ?? "";
  if (!Object.prototype.hasOwnProperty.call(screens, path)) notFound();
  const screen = screens[path as keyof typeof screens];
  if (!isHostedNeon()) return <SettingsCenter key={screen} screen={screen} />;
  const requestHeaders = await headers();
  const { user, settings } = await withHostedNeon(async ({ pool, viewer }) => {
    const account = await viewer(requestHeaders);
    if (!account) redirect("/login");
    const [user, settings] = await Promise.all([readOwnProfile(pool, account), readOwnPreferences(pool, account.id)]);
    return { user, settings };
  });
  return <SettingsCenter key={screen} screen={screen} hostedUser={user} hostedSettings={settings} />;
}
