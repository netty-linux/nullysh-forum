"use client";

import { useAuth } from "@/hooks/use-auth";
import { useAuthStore, type LocalProfileRole } from "@/lib/auth-store";
import { LOCAL_DEV_MODE, isSupabaseConfigured } from "@/lib/supabase/config";
import { ArrowRight, CircleNotch, LockSimple, WarningCircle } from "@phosphor-icons/react";
import { OrganicAccessLayout } from "@/components/organic-access-layout";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "./forum-access.module.css";

function GoogleIcon() {
  return (
    <svg width="20" height="20" aria-hidden="true" focusable="false" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

export function ForumAccess({ mode, neonPreview = false }: { mode: "login" | "register"; neonPreview?: boolean }) {
  const router = useRouter();
  const { hydrated } = useAuth();
  const authenticate = useAuthStore((state) => state.loginWithGoogle);
  const startLocalProfile = useAuthStore((state) => state.startLocalProfile);
  const [role, setRole] = useState<LocalProfileRole>("member");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const registering = mode === "register";
  const localProfile = LOCAL_DEV_MODE && !neonPreview;
  const connected = neonPreview || isSupabaseConfigured();
  const canContinue = localProfile ? hydrated : connected;
  const action = localProfile
    ? role === "admin" ? "Entrar como admin" : "Entrar como membro"
    : registering ? "Cadastrar com Google" : "Entrar com Google";

  async function enter() {
    if (!canContinue || loading) return;
    setError("");
    setLoading(true);
    try {
      if (neonPreview) {
        const response = await fetch("/api/auth/sign-in/social", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider: "google", callbackURL: "/app" }),
        });
        if (!response.ok) throw new Error();
        const { url } = await response.json();
        const destination = new URL(url);
        if (destination.origin !== "https://accounts.google.com") throw new Error();
        window.location.assign(destination.href);
        return;
      }
      const result = localProfile ? startLocalProfile(role, name) : await authenticate();
      if (!result.ok) {
        setError(result.error || "Não foi possível entrar. Tente novamente.");
        setLoading(false);
        return;
      }
      if (localProfile) router.push("/app");
    } catch {
      setError("Não foi possível iniciar a sessão. Tente novamente.");
      setLoading(false);
    }
  }

  return (
    <OrganicAccessLayout mode={mode}>
      <div className={styles.heading}>
        <h1 id="access-title">{localProfile ? "Escolher perfil de teste" : registering ? "Criar conta" : "Entrar no fórum"}</h1>
        <p>{localProfile
          ? "Use um perfil local de membro ou admin. Você pode trocar quando quiser."
          : registering ? "Faça parte da comunidade Nullysh."
          : "Acompanhe o feed e continue suas conversas."}</p>
      </div>

      <form className={styles.actionArea} onSubmit={(event) => { event.preventDefault(); void enter(); }}>
        {error && <p role="alert" className={styles.error}><WarningCircle size={16} aria-hidden />{error}</p>}
        {localProfile && (
          <fieldset className={styles.localFields}>
            <legend>Tipo de perfil</legend>
            <div className={styles.roles}>
              <label>
                <input type="radio" name="local-role" value="member" checked={role === "member"} onChange={() => setRole("member")} />
                Membro
              </label>
              <label>
                <input type="radio" name="local-role" value="admin" checked={role === "admin"} onChange={() => setRole("admin")} />
                Admin
              </label>
            </div>
            <label className={styles.profileName}>
              <span>Nome de teste <span className={styles.optional}>(opcional)</span></span>
              <span className="field-control [--field-focus:var(--access-focus)] rounded-[var(--radius-lg)]">
                <input maxLength={60} autoComplete="off" placeholder="Ex.: Netty" value={name} onChange={(event) => setName(event.target.value)} />
              </span>
            </label>
          </fieldset>
        )}
        <button
          type="submit"
          className={styles.action}
          disabled={loading || !canContinue}
          aria-busy={loading}
        >
          <span className={loading ? styles.hiddenAction : styles.actionLabel}>
            {!localProfile && connected && <GoogleIcon />}
            {action}
            {localProfile && <ArrowRight size={16} aria-hidden />}
          </span>
          {loading && <CircleNotch className={styles.spinner} size={20} aria-hidden />}
        </button>
        <span className="sr-only" role="status">{loading ? "Conectando…" : ""}</span>

        <div className={styles.status} data-access-status>
          <LockSimple size={17} weight="regular" aria-hidden />
          <div>
            <p className={styles.statusTitle}>{localProfile
              ? "Ambiente de teste"
              : neonPreview ? "Google de teste" : connected ? "Acesso por convite" : "Acesso indisponível"}</p>
            <p>{localProfile
              ? "O perfil é fictício. Nenhuma conta Google será conectada."
              : neonPreview ? "Use a conta Google autorizada para esta prévia." : connected ? "Use o e-mail autorizado pela equipe."
                : "Não foi possível disponibilizar o login agora."}</p>
          </div>
        </div>
      </form>

      {!localProfile && (
        <p className={styles.alternative}>
          {registering ? "Já tem conta?" : "Ainda não tem conta?"}{" "}
          <Link href={registering ? "/login" : "/register"}>{registering ? "Entrar" : "Criar conta"}</Link>
        </p>
      )}
    </OrganicAccessLayout>
  );
}
