"use client";

import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/lib/auth-store";
import { useForumStore } from "@/lib/forum-store";
import { buildLocalAccountArchive, ownLocalReportHistory } from "@/lib/local-account-archive";
import { REPORT_REASONS, useReportStore } from "@/lib/report-store";
import { LOCAL_DEV_MODE } from "@/lib/supabase/config";
import type { UserPublic } from "@/lib/types";
import { DownloadSimple } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import styles from "./settings-data-panel.module.css";

const REPORT_BATCH = 8;
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" });

function readyForum() {
  const persistence = useForumStore.persist;
  if (!persistence) return Promise.reject(new Error("Armazenamento local indisponível."));
  if (persistence.hasHydrated()) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const unsubscribe = persistence.onFinishHydration(() => {
      window.clearTimeout(timeout);
      unsubscribe();
      resolve();
    });
    const timeout = window.setTimeout(() => {
      unsubscribe();
      reject(new Error("O navegador ainda não terminou de carregar os dados locais."));
    }, 5000);
  });
}

export function SettingsDataPanel({ user }: { user: UserPublic }) {
  const reports = useReportStore((state) => state.reports);
  const history = useMemo(() => LOCAL_DEV_MODE ? ownLocalReportHistory(user.id, reports) : [], [reports, user.id]);
  const [visible, setVisible] = useState(REPORT_BATCH);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  async function download() {
    if (!LOCAL_DEV_MODE || exporting) return;
    setError("");
    setStatus("");
    setExporting(true);
    try {
      await readyForum();
      const auth = useAuthStore.getState();
      const active = auth.users.find((profile) => profile.id === auth.currentUserId && profile.id === user.id);
      if (!active) throw new Error("Entre novamente na sua conta local para baixar os dados.");
      const { posts, comments } = useForumStore.getState();
      const archive = buildLocalAccountArchive({
        user: active, posts, comments, reports: useReportStore.getState().reports,
      }, new Date().toISOString());
      const blob = new Blob([JSON.stringify(archive, null, 2)], { type: "application/json" });
      const address = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = address;
      anchor.download = "nullysh-dados-locais-" + archive.exportedAt.slice(0, 10) + ".json";
      document.body.appendChild(anchor);
      try { anchor.click(); }
      finally {
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(address), 1000);
      }
      setStatus("Download solicitado ao navegador.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível preparar o arquivo local.");
    } finally {
      setExporting(false);
    }
  }

  return <div className={styles.stack}>
    <section className={styles.card} aria-labelledby="settings-export-title">
      <h2 id="settings-export-title">Baixar seus dados</h2>
      {LOCAL_DEV_MODE ? <>
        <p>Baixe um JSON do perfil e dos textos de posts e comentários que você criou neste navegador. O arquivo também inclui os motivos e datas das suas denúncias locais, sem alvos ou notas.</p>
        <p>Não inclui senha, e-mail de login, mensagens, fotos ou outros anexos. O arquivo fica no seu dispositivo. Revise antes de compartilhar.</p>
        <Button onClick={() => void download()} disabled={exporting} className={styles.action}>
          <DownloadSimple size={17} aria-hidden="true" /> {exporting ? "Preparando…" : "Baixar dados locais"}
        </Button>
        {error && <p role="alert">{error}</p>}
        {status && <p role="status">{status}</p>}
      </> : <p>A exportação de contas conectadas ao servidor ainda não está disponível.</p>}
    </section>

    {LOCAL_DEV_MODE && <section className={styles.card} aria-labelledby="settings-reports-title">
      <h2 id="settings-reports-title">Minhas denúncias locais</h2>
      <p>Registros de teste deste navegador. Eles não foram enviados a uma equipe de moderação.</p>
      {history.length === 0 ? <p>Nenhuma denúncia criada com este perfil.</p> : <>
        <ul className={styles.reports}>
          {history.slice(0, visible).map((report) => <li key={report.id}>
            <span>{REPORT_REASONS.find((reason) => reason.id === report.reason)?.label ?? "Outro"}</span>
            <time dateTime={report.createdAt}>{dateFormat.format(new Date(report.createdAt))}</time>
          </li>)}
        </ul>
        {history.length > visible && <Button variant="outline" onClick={() => setVisible((count) => count + REPORT_BATCH)} className={styles.action}>
          Mostrar mais denúncias
        </Button>}
      </>}
    </section>}

    <section className={styles.card} aria-labelledby="settings-help-title">
      <h2 id="settings-help-title">Ajuda e convivência</h2>
      <details className={styles.detail}>
        <summary>Regras da comunidade</summary>
        <p>Não publique conteúdo sexual explícito, nudez, violência gráfica, golpes, ameaças, assédio, discurso de ódio ou informações privadas de outra pessoa sem permissão.</p>
        <p>Use “Denunciar postagem” no menu do post para registrar um teste de denúncia. Bloquear e silenciar são controles pessoais e não removem uma postagem da comunidade.</p>
      </details>
      <details className={styles.detail}>
        <summary>Privacidade no ambiente de teste</summary>
        <p>Use dados fictícios. As ações locais ficam neste navegador e não sincronizam entre dispositivos. São perfis de teste, não uma barreira de segurança em um computador compartilhado.</p>
        <p>A exclusão de conta no servidor, o suporte externo e o recurso de moderação ainda não foram ativados.</p>
      </details>
    </section>
  </div>;
}

