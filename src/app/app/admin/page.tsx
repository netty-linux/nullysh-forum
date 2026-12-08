"use client";

/**
 * Legado: o admin do Forum redireciona para o Nullysh Panel (Fase C).
 * Mantém deep-link ?tab=users|… → rotas do Panel.
 */

import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useAuthStore } from "@/lib/auth-store";
import { LOCAL_DEV_MODE } from "@/lib/supabase/config";
import { useVerificationStore } from "@/lib/verification-store";
import {
  getNullyshPanelUrl,
  panelPathForAdminTab,
  panelUrlForAdminTab,
} from "@/lib/panel-url";
import { ArrowSquareOut, ShieldCheck } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";

function AdminRedirectInner() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAdmin = user?.role === "admin";

  const tab = searchParams.get("tab");
  const target = useMemo(() => panelUrlForAdminTab(tab), [tab]);
  const panelHome = getNullyshPanelUrl();
  const path = panelPathForAdminTab(tab);

  useEffect(() => {
    if (!hydrated) return;
    if (user && !isAdmin) {
      router.replace("/app");
      return;
    }
    if (isAdmin && !LOCAL_DEV_MODE) {
      // Redirect hard — Panel é outro origin
      window.location.replace(target);
    }
  }, [hydrated, user, isAdmin, router, target]);

  if (!hydrated || !user) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-neutral-400">
        Carregando…
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="app-page mx-auto max-w-lg px-4 py-16 text-center">
        <p className="font-display text-base font-semibold text-[#1f1f1f]">Acesso restrito</p>
        <p className="mt-2 text-sm text-neutral-500">
          Apenas administradores acessam o backoffice.
        </p>
        <Link href="/app" className="mt-6 inline-block">
          <Button variant="outline">Voltar ao feed</Button>
        </Link>
      </div>
    );
  }

  if (LOCAL_DEV_MODE) return <LocalAdminPanel adminId={user.id} />;

  return (
    <div className="app-page mx-auto max-w-lg px-4 py-16 text-center">
      <ShieldCheck
        size={28}
        weight="fill"
        className="mx-auto text-[#1f1f1f]"
      />
      <h1 className="mt-4 text-xl font-semibold tracking-tight text-[#1f1f1f]">
        Redirecionando ao Nullysh Panel
      </h1>
      <p className="mt-2 text-sm text-neutral-500">
        A operação staff migrou para{" "}
        <span className="font-medium text-neutral-800">{panelHome}</span>
        {path !== "/" ? (
          <>
            {" "}
            · destino <code className="text-xs">{path}</code>
          </>
        ) : null}
        .
      </p>
      <a href={target} className="mt-6 inline-block">
        <Button className="gap-2">
          Abrir Panel
          <ArrowSquareOut size={16} weight="bold" />
        </Button>
      </a>
      <p className="mt-4 text-[12px] text-neutral-400">
        Se o redirect automático falhar, use o botão acima.
      </p>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center text-sm text-neutral-400">
          Carregando…
        </div>
      }
    >
      <AdminRedirectInner />
    </Suspense>
  );
}

function LocalAdminPanel({ adminId }: { adminId: string }) {
  const requests = useVerificationStore((state) => state.requests);
  const review = useVerificationStore((state) => state.reviewRequest);
  const setVerified = useAuthStore((state) => state.setVerified);
  const [message, setMessage] = useState("");

  function decide(id: string, decision: "approved" | "rejected") {
    if (!LOCAL_DEV_MODE || useAuthStore.getState().users.find(
      (user) => user.id === useAuthStore.getState().currentUserId
    )?.role !== "admin") return;
    const result = review(id, decision, adminId);
    if (result.ok && decision === "approved") void setVerified(result.request.userId, true);
    setMessage(!result.ok ? result.error : decision === "approved" ? "Solicitação aprovada." : "Solicitação recusada.");
  }

  return (
    <section className="app-page mx-auto w-full max-w-2xl space-y-5 px-4 py-8 sm:px-6">
      <div>
        <h1 className="font-display text-3xl">Painel local</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">Teste a revisão de verificações sem alterar dados de produção.</p>
      </div>
      <div className="organic-surface space-y-4 p-5">
        <h2 className="text-lg">Verificações</h2>
        {message && <p role="status">{message}</p>}
        {requests.length === 0 && <p className="text-sm text-[var(--text-secondary)]">Nenhuma solicitação local. Envie uma pelo perfil de membro.</p>}
        {requests.map((request) => (
          <div key={request.id} className="space-y-3 border-t forum-hairline pt-4">
            <p className="font-semibold">{request.userName}</p>
            <p className="break-words text-sm text-[var(--text-secondary)]">{request.reason}</p>
            {request.status === "pending" ? (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => decide(request.id, "approved")}>Aprovar</Button>
                <Button variant="outline" onClick={() => decide(request.id, "rejected")}>Recusar</Button>
              </div>
            ) : <p className="text-sm">{request.status === "approved" ? "Aprovada" : "Recusada"}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
