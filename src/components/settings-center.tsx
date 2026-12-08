"use client";

import { HiddenWordsSettings } from "@/components/hidden-words-settings";
import { SettingsPrivacyPanel } from "@/components/settings-privacy-panel";
import { SettingsNotificationsPanel, SettingsPreferencesPanel } from "@/components/settings-preferences-panel";
import { SettingsDataPanel } from "@/components/settings-data-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { isEmailAllowed } from "@/lib/access-control";
import { useAuthStore } from "@/lib/auth-store";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { LOCAL_DEV_MODE, isSupabaseConfigured } from "@/lib/supabase/config";
import type { ForumSettings } from "@/lib/forum-settings-model";
import type { UserPublic } from "@/lib/types";
import { displayUsername, normalizeUsername, usernameValidationError } from "@/lib/utils";
import { ArrowLeft, At, Bell, CaretRight, EnvelopeSimple, FileText, Key, Lock, ShieldCheck, SignOut, SlidersHorizontal, UserCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import styles from "./settings-center.module.css";

const ROOT = "/app/settings";
const ACCOUNT = ROOT + "/conta";
const SECURITY = ROOT + "/seguranca";
const pageTitles = {
  overview: "Configurações", account: "Conta", security: "Segurança",
  privacy: "Privacidade e proteção", notifications: "Notificações",
  preferences: "Preferências e acessibilidade", data: "Seus dados e ajuda",
} as const;
const editors = {
  bio: { title: "Bio", label: "Sua bio", detail: "Conte um pouco sobre você. A bio aparece no seu perfil público.", back: ACCOUNT, autoComplete: "off", maxLength: 280 },
  name: { title: "Nome público", label: "Nome", detail: "Esse nome aparece no seu perfil e nas publicações.", back: ACCOUNT, autoComplete: "name", maxLength: 60 },
  username: { title: "Nome de usuário", label: "Seu @", detail: "Use de 3 a 24 letras, números ou sublinhados.", back: ACCOUNT, autoComplete: "username", maxLength: 25 },
  email: { title: "E-mail de login", label: "Novo e-mail", detail: "Seu e-mail não aparece no perfil público.", back: ACCOUNT, autoComplete: "email", maxLength: 254 },
  password: { title: "Alterar senha", label: "Nova senha", detail: "Use pelo menos 8 caracteres e uma senha diferente da atual.", back: SECURITY, autoComplete: "new-password", maxLength: 128 },
} as const;

type Field = keyof typeof editors;
type Screen = keyof typeof pageTitles | Field;
type Identity = { status: "local" | "loading" | "ready" | "unavailable"; email?: string; providers?: string[] };
const initialIdentity: Identity = {
  status: LOCAL_DEV_MODE ? "local" : isSupabaseConfigured() ? "loading" : "unavailable",
};

function maskEmail(email: string) {
  const at = email.lastIndexOf("@");
  return at > 0 ? email.slice(0, 1) + "•••" + email.slice(at) : "Não informado";
}

function SettingsRow({ href, icon, title, value }: {
  href?: string; icon: ReactNode; title: string; value?: string;
}) {
  const body = <>
    <span className={styles.icon} aria-hidden>{icon}</span>
    <span className={styles.rowCopy}>
      <span className={styles.rowTitle}>{title}</span>
      {value && <span className={styles.value}>{value}</span>}
    </span>
    {href && <CaretRight size={16} className={styles.chevron} aria-hidden />}
  </>;
  return href
    ? <Link href={href} className={styles.row}>{body}</Link>
    : <div className={styles.row}>{body}</div>;
}

export function SettingsCenter({ screen, hostedUser, hostedSettings }: { screen: Screen; hostedUser?: UserPublic; hostedSettings?: ForumSettings }) {
  const { user: localUser } = useAuth();
  const user = hostedUser ?? localUser;
  if (!user) return null;
  return <SettingsContent key={user.id + ":" + screen} user={user} screen={screen} hosted={!!hostedUser} hostedSettings={hostedSettings} />;
}

function SettingsContent({ screen, user, hosted, hostedSettings }: { screen: Screen; user: UserPublic; hosted: boolean; hostedSettings?: ForumSettings }) {
  const router = useRouter();
  const logout = useAuthStore((state) => state.logout);
  const [identity, setIdentity] = useState<Identity>(hosted ? { status: "ready", email: user.email, providers: ["google"] } : initialIdentity);
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const [draft, setDraft] = useState(() => screen === "name" ? user.name : screen === "username" ? displayUsername(user) : screen === "bio" ? user.bio ?? "" : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const needsIdentity = screen === "account" || screen === "security" || screen === "email" || screen === "password";

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!notice) return;
    summary.current?.focus();
  }, [notice]);

  useEffect(() => {
    if (hosted || LOCAL_DEV_MODE || !needsIdentity) return;
    const client = getSupabaseBrowser();
    if (!client) return;
    let stale = false;
    void client.auth.getUser().then(({ data, error }) => {
      if (stale) return;
      if (error || data.user?.id !== user.id) {
        setIdentity({ status: "unavailable" });
        return;
      }
      const providers = (data.user.identities ?? []).map(({ provider }) => provider);
      if (typeof data.user.app_metadata.provider === "string") providers.push(data.user.app_metadata.provider);
      setIdentity({ status: "ready", email: data.user.email, providers: [...new Set(providers)] });
    }).catch(() => { if (!stale) setIdentity({ status: "unavailable" }); });
    return () => { stale = true; };
  }, [hosted, needsIdentity, user.id]);

  const canEditEmail = !hosted && (identity.status === "local" || (identity.status === "ready" && Boolean(identity.email)));
  const canEditPassword = identity.status === "ready" && Boolean(identity.providers?.includes("email"));
  const editor = screen in editors ? editors[screen as Field] : null;
  const title = editor?.title ?? pageTitles[screen as keyof typeof pageTitles];
  const back = editor?.back ?? ROOT;
  const backLabel = back === ACCOUNT ? "Voltar para Conta" : back === SECURITY ? "Voltar para Segurança" : "Voltar para Configurações";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || notice || !editor) return;
    setError("");
    const value = screen === "password" ? draft : draft.trim();
    if (!value && screen !== "bio") { setError("Preencha o campo antes de salvar."); return; }
    setSaving(true);
    try {
      if (screen === "name" || screen === "username" || screen === "bio" || (screen === "email" && LOCAL_DEV_MODE)) {
        let changes: { name?: string; username?: string; email?: string; bio?: string };
        if (screen === "name") changes = { name: value };
        else if (screen === "username") {
          const validation = usernameValidationError(value);
          if (validation) { setError(validation); return; }
          changes = { username: normalizeUsername(value) };
        } else if (screen === "bio") changes = { bio: value };
        else changes = { email: value.toLowerCase() };
        if (hosted) {
          const response = await fetch("/api/neon-preview/account/profile", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(changes),
          });
          if (!response.ok) {
            const result = await response.json();
            setError(result.error || "Não foi possível atualizar o perfil.");
            return;
          }
          router.refresh();
          setNotice("Alteração salva.");
          return;
        }
        const result = await updateProfile(changes);
        if (!result.ok) { setError(result.error); return; }
        if (screen === "username" && displayUsername(result.user) !== changes.username) {
          setError("Não foi possível confirmar a alteração do @.");
          return;
        }
        setNotice("Alteração salva.");
        return;
      }

      if (screen !== "email" && screen !== "password") return;
      if (screen === "email" ? !canEditEmail : !canEditPassword) {
        setError("Essa alteração não está disponível para este login.");
        return;
      }
      const client = getSupabaseBrowser();
      if (!client) { setError("Não foi possível acessar sua sessão."); return; }
      const { data: auth, error: authError } = await client.auth.getUser();
      if (authError || auth.user?.id !== user.id) {
        setError("Não foi possível confirmar sua sessão. Entre novamente.");
        return;
      }
      if (screen === "email") {
        const next = value.toLowerCase();
        if (next === auth.user.email?.toLowerCase()) { setError("Esse já é seu e-mail de login."); return; }
        if (!isEmailAllowed(next)) {
          setError("O novo e-mail precisa estar na lista de acesso do fórum.");
          return;
        }
        // Do not write the profile e-mail before the auth provider confirms it.
        const { data, error: updateError } = await client.auth.updateUser({ email: next });
        if (updateError) { setError("O serviço de login não aceitou a alteração. Seu e-mail não foi trocado."); return; }
        setNotice(data.user?.email?.toLowerCase() === next
          ? "E-mail de login atualizado."
          : "Pedido enviado. Confira as mensagens de confirmação para concluir a troca.");
      } else {
        const usesPassword = auth.user.app_metadata.provider === "email" || auth.user.identities?.some((item) => item.provider === "email");
        if (!usesPassword) { setError("A senha é gerenciada pelo seu provedor de login."); return; }
        if (value.length < 8) { setError("Use pelo menos 8 caracteres."); return; }
        const { error: updateError } = await client.auth.updateUser({ password: value });
        if (updateError) { setError("Não foi possível alterar a senha. Confira se ela é diferente da atual ou entre novamente."); return; }
        setNotice("Senha alterada.");
      }
      setDraft("");
    } catch {
      setError("Não foi possível salvar agora. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  const email = identity.status === "ready" ? identity.email ?? "" : user.email;
  const providerNames = identity.providers?.filter((provider) => provider !== "email")
    .map((provider) => provider === "google" ? "Google" : provider === "github" ? "GitHub" : "provedor externo");
  const provider = identity.status === "local" ? "Perfil local de teste" :
    identity.status === "loading" ? "Consultando sessão…" :
    canEditPassword ? "E-mail e senha" :
    providerNames?.length ? [...new Set(providerNames)].join(", ") : "Não identificado";
  const unavailable = screen === "email" ? !canEditEmail : screen === "password" && !canEditPassword;

  return (
    <div className={styles.page}>
      {screen !== "overview" && <Link href={back} className={styles.back}><ArrowLeft size={18} aria-hidden /> {backLabel}</Link>}
      <header className={styles.header}>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {editor && <p>{editor.detail}</p>}{screen === "overview" && <p>Gerencie sua conta e escolha como quer usar o fórum.</p>}
      </header>

      {screen === "overview" && <div className={styles.list} aria-label="Categorias">
        <SettingsRow href={ACCOUNT} icon={<UserCircle size={22} />} title="Conta" value="Nome, @ e e-mail" />
        <SettingsRow href={SECURITY} icon={<ShieldCheck size={22} />} title="Segurança" value="Método de login e sessão atual" />
        <SettingsRow href={ROOT + "/privacidade"} icon={<Lock size={22} />} title="Privacidade e proteção" value="Bloqueios, silenciados e palavras ocultas" />
        <SettingsRow href={ROOT + "/notificacoes"} icon={<Bell size={22} />} title="Notificações" value="Atividade e alertas no fórum" />
        <SettingsRow href={ROOT + "/preferencias"} icon={<SlidersHorizontal size={22} />} title="Preferências e acessibilidade" value="Tema, movimento e conteúdo" />
        <SettingsRow href={ROOT + "/dados"} icon={<FileText size={22} />} title="Seus dados e ajuda" value="Cópia dos dados e suporte" />
      </div>}

      {screen === "account" && <div className={styles.list}>
        <SettingsRow href={ACCOUNT + "/nome"} icon={<UserCircle size={20} />} title="Nome público" value={user.name} />
        <SettingsRow href={ACCOUNT + "/usuario"} icon={<At size={19} />} title="Nome de usuário" value={"@" + displayUsername(user)} />
        <SettingsRow href={ACCOUNT + "/bio"} icon={<FileText size={20} />} title="Bio" value={user.bio?.trim() || "Adicionar uma bio"} />
        <SettingsRow href="/app/profile" icon={<UserCircle size={20} />} title={hosted ? "Ver perfil público" : "Editar foto e capa"} />
        <SettingsRow href={canEditEmail ? ACCOUNT + "/email" : undefined} icon={<EnvelopeSimple size={20} />}
          title="E-mail de login" value={identity.status === "loading" ? "Consultando sessão…" : maskEmail(email)} />
      </div>}

      {screen === "privacy" && <SettingsPrivacyPanel user={user} />}
      {screen === "notifications" && <SettingsNotificationsPanel user={user} hostedSettings={hostedSettings} />}
      {screen === "preferences" && <SettingsPreferencesPanel user={user} hostedSettings={hostedSettings} />}
      {screen === "data" && <SettingsDataPanel user={user} />}

      {screen === "security" && <div className={styles.list}>
        <SettingsRow icon={<ShieldCheck size={20} />} title="Método de login" value={provider} />
        {canEditPassword && <SettingsRow href={SECURITY + "/senha"} icon={<Key size={20} />} title="Alterar senha" />}
        <button type="button" className={styles.row + " " + styles.sessionExit} disabled={saving} onClick={async () => {
          if (saving) return;
          setSaving(true); setError("");
          try {
            if (!hosted) { await logout(); return; }
            const response = await fetch("/api/auth/sign-out", {
              method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
            });
            if (!response.ok) throw new Error("Sign-out failed");
            window.location.assign("/login");
          }
          catch { setError("Não foi possível encerrar a sessão. Tente novamente."); setSaving(false); }
        }}>
          <span className={styles.icon}><SignOut size={20} aria-hidden /></span>
          <span className={styles.rowCopy}><span className={styles.rowTitle}>Sair deste navegador</span></span>
        </button>
      </div>}

      {screen === "security" && <>
        {error && <p role="alert" className={styles.sectionNote}>{error}</p>}
        {identity.status === "local" && <p className={styles.sectionNote}>Este perfil é de teste. Recuperação de conta, autenticação em duas etapas e outros dispositivos não estão ativos no modo local.</p>}
        <HiddenWordsSettings userId={user.id} />
      </>}

      {editor && (
        notice ? <div className={styles.editor}>
          <p role="status" ref={summary} tabIndex={-1}>{notice}</p>
          <Link className={styles.return} href={editor.back}>{backLabel}</Link>
        </div> :
        unavailable ? <p role="status" className={styles.editor}>
          {identity.status === "loading" ? "Consultando sessão…" : screen === "password"
            ? "Seu método de login não permite alterar a senha aqui."
            : "A edição do e-mail não está disponível nesta sessão."}
        </p> :
        <form className={styles.editor} onSubmit={save}>
          {screen === "bio" ? <label className={styles.bioLabel}>{editor.label}
            <span className="field-control">
              <textarea maxLength={editor.maxLength} rows={4} value={draft}
                onChange={(event) => { setDraft(event.target.value); setError(""); }} />
            </span>
            <span className={styles.value}>{draft.length}/{editor.maxLength}</span>
            {error && <span role="alert">{error}</span>}
          </label> : <Input
            label={editor.label}
            name={"settings-" + screen}
            type={screen === "email" ? "email" : screen === "password" ? "password" : "text"}
            autoComplete={editor.autoComplete}
            spellCheck={screen === "name"}
            maxLength={editor.maxLength}
            minLength={screen === "password" ? 8 : undefined}
            value={draft}
            error={error}
            onChange={(event) => { setDraft(event.target.value); setError(""); }}
            required
          />}
          <div className={styles.actions}>
            {saving ? <span className={styles.cancel} aria-disabled="true">Cancelar</span> :
              <Link className={styles.cancel} href={editor.back}>Cancelar</Link>}
            <Button type="submit" loading={saving} disabled={screen !== "bio" && !draft.trim()}>Salvar</Button>
          </div>
        </form>
      )}
    </div>
  );
}
