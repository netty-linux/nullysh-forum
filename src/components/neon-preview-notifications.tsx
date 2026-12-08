"use client";

import { pollNeonSnapshot } from "@/lib/neon-staging-poll";
import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from "react";
import { Bell } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";

export type PreviewNotification = {
  id: string;
  kind: "follow" | "like" | "comment";
  actorName: string;
  read: boolean;
};

const filters = [
  ["all", "Todas"],
  ["follow", "Seguidores"],
  ["like", "Curtidas"],
  ["comment", "Comentários"],
  ["unread", "Não lidas"],
] as const;

type Filter = (typeof filters)[number][0];

const messages = {
  follow: "começou a seguir você.",
  like: "curtiu sua publicação.",
  comment: "comentou na sua publicação.",
};

export function NeonPreviewNotifications({ polling, notifications, unreadCount: initialUnreadCount, compact = false }: { polling: boolean; notifications: PreviewNotification[]; unreadCount: number; compact?: boolean }) {
  const router = useRouter();
  const locked = useRef(false);
  const [sending, setSending] = useState<"read-all" | "clear" | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState("");

  const [filter, setFilter] = useState<Filter>("all");
  const [streamVersion, setStreamVersion] = useState(0);
  const [live, setLive] = useState<{
    filter: Filter;
    notifications: PreviewNotification[];
    unreadCount: number;
    hasNotifications: boolean;
  } | null>(null);
  const [connectionError, setConnectionError] = useState("");
  const snapshot = live?.filter === filter ? live : null;
  const visible = connectionError ? [] : snapshot?.notifications ?? (filter === "all" && !live ? notifications : []);
  const unreadCount = connectionError ? 0 : live?.unreadCount ?? initialUnreadCount;
  const hasNotifications = !connectionError && (live?.hasNotifications ?? notifications.length > 0);
  const loading = !connectionError && !snapshot && (filter !== "all" || live !== null);

  useEffect(() => {
    if (polling) return pollNeonSnapshot<Omit<NonNullable<typeof live>, "filter">>("/api/neon-preview/notifications?filter=" + filter, (snapshot) => {
      setLive({ ...snapshot, filter });
      setConnectionError("");
    }, (expired) => setConnectionError(expired
      ? "Sua sessão terminou. Entre novamente para ver as notificações."
      : "Conexão com as notificações interrompida."));

    const stream = new EventSource("/api/neon-preview/notifications/live?filter=" + filter);
    stream.onmessage = (event) => {
      setLive({ ...JSON.parse(event.data), filter });
      setConnectionError("");
    };
    stream.onerror = () => setConnectionError("Conexão com as notificações interrompida.");
    stream.addEventListener("session-ended", () => {
      stream.close();
      setConnectionError("Sua sessão terminou. Entre novamente para ver as notificações.");
    });
    return () => stream.close();
  }, [filter, polling, streamVersion]);

  const busy = sending !== null || opening !== null;

  async function openNotification(id: string, panel: HTMLDetailsElement | null) {
    if (locked.current || busy) return;
    locked.current = true;
    setOpening(id);
    setError("");
    try {
      const response = await fetch("/api/neon-preview/notifications/" + encodeURIComponent(id) + "/read", { method: "POST" });
      if (!response.ok) {
        if (response.status === 404) {
          setError("Este post ou perfil não está mais disponível.");
          setStreamVersion((version) => version + 1);
          return;
        }
        throw new Error();
      }
      if (panel) panel.open = false;
      router.push("/app?notification=" + encodeURIComponent(id));
    } catch {
      setError("Não foi possível abrir a notificação. Tente novamente.");
    } finally {
      locked.current = false;
      setOpening(null);
    }
  }

  async function updateHistory(action: "read-all" | "clear") {
    if (locked.current || busy) return;
    locked.current = true;
    setSending(action);
    setError("");
    try {
      const response = await fetch("/api/neon-preview/notifications/" + action, { method: "POST" });
      if (!response.ok) throw new Error();
      setConfirmClear(false);
    } catch {
      setError(action === "clear"
        ? "Não foi possível limpar o histórico. Tente novamente."
        : "Não foi possível marcar as notificações. Tente novamente.");
    } finally {
      locked.current = false;
      setSending(null);
    }
  }

  return (
    <details>
      <summary
        aria-label={unreadCount ? `Notificações, ${unreadCount} ${unreadCount === 1 ? "não lida" : "não lidas"}` : "Notificações"}
        className="flex min-h-10 cursor-pointer list-none items-center gap-[var(--space-2)] rounded-full px-[var(--space-3)] text-[var(--text-14)] hover:bg-[var(--surface)] active:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] [&::-webkit-details-marker]:hidden"
      >
        <Bell size={18} aria-hidden />
        <span className={compact ? "sr-only" : undefined}>Notificações</span>
        {unreadCount > 0 && <span aria-hidden className="rounded-full bg-[var(--accent)] px-[var(--space-2)] text-[var(--text-13)] text-[var(--accent-fg)]">{unreadCount}</span>}
      </summary>
      <div className="absolute right-[var(--space-5)] z-20 mt-[var(--space-2)] max-h-96 w-72 max-w-[calc(100vw-var(--space-8))] overflow-auto rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface-elevated)] p-[var(--space-3)] shadow-[var(--shadow-md)]">
        {hasNotifications && (
          <div className="mb-[var(--space-3)] flex justify-end">
            <Button variant="outline" size="sm" disabled={!unreadCount || busy} loading={sending === "read-all"} onClick={() => void updateHistory("read-all")}>
              Marcar todas como lidas
            </Button>
          </div>
        )}
        <div role="group" aria-label="Filtrar notificações" className="mb-[var(--space-3)] flex flex-wrap gap-[var(--space-1)]">
          {filters.map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={filter === value ? "primary" : "outline"}
              aria-pressed={filter === value}
              onClick={() => {
                if (filter !== value) setFilter(value);
                else if (connectionError) setStreamVersion((version) => version + 1);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        {error && <p role="alert" className="field-error">{error}</p>}
        {connectionError ? (
          <p role="status" className="field-error">{connectionError}</p>
        ) : loading ? (
          <p role="status" className="text-[var(--text-14)] text-[var(--text-secondary)]">Carregando notificações…</p>
        ) : visible.length ? (
          <ul aria-label="Suas notificações" className="grid gap-[var(--space-3)]">
            {visible.map((notice) => (
              <li key={notice.id}>
                <Button
                  variant="outline"
                  className="h-auto min-h-10 w-full flex-wrap !justify-start whitespace-normal py-[var(--space-2)] text-left"
                  disabled={busy}
                  loading={opening === notice.id}
                  onClick={(event) => void openNotification(notice.id, event.currentTarget.closest("details"))}
                >
                  <span className="min-w-0 break-words text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary)]">{notice.actorName}</span>{" "}
                    {messages[notice.kind]}
                    {!notice.read && <span className="ml-[var(--space-2)] text-[var(--text-13)] font-semibold text-[var(--text-primary)]">Não lida</span>}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[var(--text-14)] text-[var(--text-secondary)]">{filter === "all" ? "Você ainda não tem notificações." : "Nenhuma notificação neste filtro."}</p>
        )}
        {hasNotifications && (
          <footer className="mt-[var(--space-3)] border-t border-[var(--border)] pt-[var(--space-3)]">
            {confirmClear ? (
              <>
                <p className="mb-[var(--space-2)] text-[var(--text-14)]">Limpar o histórico desta conta?</p>
                <div className="flex flex-wrap justify-end gap-[var(--space-2)]">
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmClear(false)}>Cancelar</Button>
                  <Button size="sm" variant="danger" disabled={busy} loading={sending === "clear"} onClick={() => void updateHistory("clear")}>Limpar</Button>
                </div>
              </>
            ) : (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmClear(true)}>Limpar histórico</Button>
            )}
          </footer>
        )}
      </div>
    </details>
  );
}
