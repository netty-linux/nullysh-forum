"use client";

import { remoteToAppNotification, useNotificationStore } from "@/lib/notification-store";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { fetchRemoteNotifications } from "@/lib/supabase/posts-service";
import { useEffect, useState } from "react";

export function useNotificationSync(userId: string, liveId?: string) {
  const [attempt, setAttempt] = useState(0);
  const [sync, setSync] = useState<"loading" | "ready" | "error">(isSupabaseConfigured() ? "loading" : "ready");
  const mergeRemote = useNotificationStore((s) => s.mergeRemote);
  const upsertRemote = useNotificationStore((s) => s.upsertRemote);
  const clearLive = useNotificationStore((s) => s.clearLive);

  useEffect(() => {
    if (!liveId) return;
    const timer = window.setTimeout(() => {
      if (useNotificationStore.getState().live?.id === liveId) clearLive();
    }, 5400);
    return () => window.clearTimeout(timer);
  }, [clearLive, liveId]);

  useEffect(() => {
    const client = getSupabaseBrowser();
    if (!client) return;
    let active = true;
    let subscribed = false;
    let generation = 0;
    async function load() {
      const request = ++generation;
      try {
        const remote = await fetchRemoteNotifications(userId);
        if (!active || request !== generation) return;
        mergeRemote(remote.map(remoteToAppNotification));
        setSync("ready");
      } catch {
        if (active && request === generation) setSync("error");
      }
    }
    const channel = client.channel("nullysh-notifs-" + userId)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: "user_id=eq." + userId }, (payload) => {
        if (!active) return;
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id?: string }).id;
          if (!id) return;
          useNotificationStore.setState((state) => ({
            items: state.items.filter((item) => item.id !== id || item.userId !== userId),
            live: state.live?.id === id && state.live.userId === userId ? null : state.live,
          }));
          return;
        }
        const row = payload.new as Record<string, unknown>;
        if (!row.id || row.user_id !== userId) return;
        upsertRemote(remoteToAppNotification({
          id: String(row.id),
          userId,
          type: String(row.type),
          title: String(row.title ?? "Notificação"),
          body: String(row.body ?? ""),
          href: String(row.href ?? ""),
          actorId: row.actor_id ? String(row.actor_id) : undefined,
          actorName: row.actor_name ? String(row.actor_name) : undefined,
          read: Boolean(row.read),
          createdAt: String(row.created_at ?? new Date().toISOString()),
          dedupeKey: row.dedupe_key ? String(row.dedupe_key) : undefined,
        }), { toast: payload.eventType === "INSERT" && !row.read });
      })
      .subscribe((status) => {
        if (!active || status !== "SUBSCRIBED") return;
        if (subscribed) void load();
        subscribed = true;
      });
    void load();
    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, [attempt, mergeRemote, upsertRemote, userId]);

  return { sync, refresh: () => { setSync("loading"); setAttempt((n) => n + 1); } };
}
