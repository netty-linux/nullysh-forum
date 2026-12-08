"use client";

import { OrganicAccessLayout } from "@/components/organic-access-layout";
import { CircleNotch, LockSimple, WarningCircle } from "@phosphor-icons/react";
import Link from "next/link";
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

export function NeonGoogleAccess({ mode }: { mode: "login" | "register" }) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const registering = mode === "register";

  async function enter() {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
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
    } catch {
      setError("Não foi possível iniciar a sessão. Tente novamente.");
      setLoading(false);
    }
  }

  return (
    <OrganicAccessLayout mode={mode}>
      <div className={styles.heading}>
        <h1 id="access-title">{registering ? "Criar conta" : "Entrar no fórum"}</h1>
        <p>{registering ? "Faça parte da comunidade Nullysh." : "Acompanhe o feed e continue suas conversas."}</p>
      </div>
      <form className={styles.actionArea} onSubmit={(event) => { event.preventDefault(); void enter(); }}>
        {error && <p role="alert" className={styles.error}><WarningCircle size={16} aria-hidden />{error}</p>}
        <button type="submit" className={styles.action} disabled={loading} aria-busy={loading}>
          <span className={loading ? styles.hiddenAction : styles.actionLabel}>
            <GoogleIcon />
            {registering ? "Cadastrar com Google" : "Entrar com Google"}
          </span>
          {loading && <CircleNotch className={styles.spinner} size={20} aria-hidden />}
        </button>
        <span className="sr-only" role="status">{loading ? "Conectando…" : ""}</span>
        <div className={styles.status}>
          <LockSimple size={17} aria-hidden />
          <div>
            <p className={styles.statusTitle}>Google de teste</p>
            <p>Use a conta Google autorizada para esta prévia.</p>
          </div>
        </div>
      </form>
      <p className={styles.alternative}>
        {registering ? "Já tem conta?" : "Ainda não tem conta?"}{" "}
        <Link href={registering ? "/login" : "/register"}>{registering ? "Entrar" : "Criar conta"}</Link>
      </p>
    </OrganicAccessLayout>
  );
}
