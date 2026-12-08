import { SettingsCenter } from "@/components/settings-center";
import { notFound } from "next/navigation";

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
  return <SettingsCenter key={screen} screen={screen} />;
}
