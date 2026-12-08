"use client";

import { uid } from "./utils";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type NotificationType =
  | "like"
  | "dislike"
  | "comment"
  | "repost"
  | "dm"
  | "follow"
  | "reaction"
  | "material"
  | "video"
  | "event";

export type AppNotification = {
  id: string;
  /** Quem recebe */
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  actorId?: string;
  actorName?: string;
  read: boolean;
  createdAt: string;
  /** chave anti-spam (ex.: like:postId:actorId) */
  dedupeKey?: string;
};

type CatalogSeen = {
  materials: string[];
  videos: string[];
  /** eventId já avisados (início) */
  eventStarts: string[];
  /** primeira hidratação do catálogo sem spam */
  catalogBooted: boolean;
};

interface NotificationState {
  items: AppNotification[];
  /** toast “barulinho” atual */
  live: AppNotification | null;
  catalogSeen: CatalogSeen;
  push: (
    input: Omit<AppNotification, "id" | "read" | "createdAt"> & {
      dedupeKey?: string;
    }
  ) => AppNotification | null;
  /** Mescla notificações vindas do Supabase (fonte multi-user) */
  mergeRemote: (remote: AppNotification[]) => void;
  /** Uma notificação realtime (INSERT) */
  upsertRemote: (n: AppNotification, opts?: { toast?: boolean }) => void;
  markRead: (id: string) => void;
  markAllRead: (userId: string, ids: readonly string[]) => Promise<void>;
  /** Remove todas as notificações do usuário (esvazia a lista). */
  clearForUser: (userId: string, ids: readonly string[]) => Promise<void>;
  clearLive: () => void;
  unreadCount: (userId: string) => number;
  forUser: (userId: string) => AppNotification[];
  setCatalogBooted: (v: boolean) => void;
  markMaterialSeen: (id: string) => void;
  markVideoSeen: (id: string) => void;
  markEventStartSeen: (id: string) => void;
}

const NOTIF_TYPES: NotificationType[] = [
  "like",
  "dislike",
  "comment",
  "repost",
  "dm",
  "follow",
  "reaction",
  "material",
  "video",
  "event",
];

export function asNotifType(t: string): NotificationType {
  return (NOTIF_TYPES as string[]).includes(t)
    ? (t as NotificationType)
    : "like";
}

/** Mapeia linha do Supabase → AppNotification */
export function remoteToAppNotification(r: {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  href: string;
  actorId?: string;
  actorName?: string;
  read: boolean;
  createdAt: string;
  dedupeKey?: string;
}): AppNotification {
  return {
    id: r.id,
    userId: r.userId,
    type: asNotifType(r.type),
    title: r.title,
    body: r.body,
    href: r.href || "/app",
    actorId: r.actorId,
    actorName: r.actorName,
    read: r.read,
    createdAt: r.createdAt,
    dedupeKey: r.dedupeKey,
  };
}

const MAX_ITEMS = 80;

export const useNotificationStore = create<NotificationState>()(
  persist(
    (set, get) => ({
      items: [],
      live: null,
      catalogSeen: {
        materials: [],
        videos: [],
        eventStarts: [],
        catalogBooted: false,
      },

      push: (input) => {
        if (!input.userId) return null;
        // não notifica a si mesmo
        if (input.actorId && input.actorId === input.userId) return null;

        if (input.dedupeKey) {
          const recent = get().items.find(
            (n) =>
              n.userId === input.userId &&
              n.dedupeKey === input.dedupeKey &&
              Date.now() - new Date(n.createdAt).getTime() < 1000 * 60 * 30
          );
          if (recent) return null;
        }

        const n: AppNotification = {
          id: uid("ntf"),
          userId: input.userId,
          type: input.type,
          title: input.title,
          body: input.body,
          href: input.href,
          actorId: input.actorId,
          actorName: input.actorName,
          read: false,
          createdAt: new Date().toISOString(),
          dedupeKey: input.dedupeKey,
        };

        set((s) => ({
          items: [n, ...s.items].slice(0, MAX_ITEMS),
          live: n,
        }));
        return n;
      },

      mergeRemote: (remote) => {
        if (!remote.length) return;
        set((s) => {
          const byId = new Map(s.items.map((n) => [n.id, n]));
          const byDedupe = new Map(
            s.items
              .filter((n) => n.dedupeKey)
              .map((n) => [`${n.userId}:${n.dedupeKey}`, n])
          );
          for (const r of remote) {
            if (byId.has(r.id)) {
              const previous = byId.get(r.id)!;
              byId.set(r.id, { ...previous, ...r, read: previous.read || r.read });
              continue;
            }
            const dk = r.dedupeKey
              ? `${r.userId}:${r.dedupeKey}`
              : null;
            if (dk && byDedupe.has(dk)) {
              // já existe local com mesma chave — preferir id remoto
              const old = byDedupe.get(dk)!;
              byId.delete(old.id);
              byId.set(r.id, r);
              byDedupe.set(dk, r);
              continue;
            }
            byId.set(r.id, r);
            if (dk) byDedupe.set(dk, r);
          }
          const items = Array.from(byId.values())
            .sort(
              (a, b) =>
                new Date(b.createdAt).getTime() -
                new Date(a.createdAt).getTime()
            )
            .slice(0, MAX_ITEMS);
          return { items };
        });
      },

      upsertRemote: (n, opts) => {
        if (!n.userId) return;
        if (n.actorId && n.actorId === n.userId) return;
        set((s) => {
          const exists = s.items.some((x) => x.id === n.id);
          if (exists) {
            return {
              items: s.items.map((x) => (x.id === n.id ? { ...n, read: x.read || n.read } : x)),
            };
          }
          if (n.dedupeKey) {
            const dup = s.items.find(
              (x) =>
                x.userId === n.userId && x.dedupeKey === n.dedupeKey
            );
            if (dup) {
              return {
                items: s.items.map((x) => (x.id === dup.id ? n : x)),
                live: opts?.toast === false ? s.live : n,
              };
            }
          }
          return {
            items: [n, ...s.items].slice(0, MAX_ITEMS),
            live: opts?.toast === false ? s.live : n,
          };
        });
      },

      markRead: (id) => {
        const current = get().items.find((item) => item.id === id);
        if (!current || current.read) return;
        set((state) => ({
          items: state.items.map((item) => item.id === id ? { ...item, read: true } : item),
          live: state.live?.id === id ? null : state.live,
        }));
        if (!id.startsWith("ntf")) {
          void import("@/lib/supabase/posts-service")
            .then(({ markRemoteNotificationsRead }) => markRemoteNotificationsRead(current.userId, [id]))
            .catch(() => {
              // Keep the alert reachable if the remote acknowledgement fails.
              set((state) => ({
                items: state.items.map((item) => item.id === id && item.userId === current.userId ? { ...item, read: false } : item),
              }));
            });
        }
      },

      markAllRead: async (userId, ids) => {
        const selected = new Set(ids);
        const remote = get().items.filter((item) =>
          item.userId === userId && selected.has(item.id) && !item.read && !item.id.startsWith("ntf")
        ).map((item) => item.id);
        if (remote.length) {
          const { markRemoteNotificationsRead } = await import("@/lib/supabase/posts-service");
          await markRemoteNotificationsRead(userId, remote);
        }
        set((state) => ({
          items: state.items.map((item) => item.userId === userId && selected.has(item.id) && !item.read ? { ...item, read: true } : item),
          live: state.live?.userId === userId && selected.has(state.live.id) ? null : state.live,
        }));
      },

      clearForUser: async (userId, ids) => {
        const selected = new Set(ids);
        const remote = get().items.filter((item) =>
          item.userId === userId && selected.has(item.id) && !item.id.startsWith("ntf")
        ).map((item) => item.id);
        if (remote.length) {
          const { clearRemoteNotifications } = await import("@/lib/supabase/posts-service");
          await clearRemoteNotifications(userId, remote);
        }
        set((state) => ({
          items: state.items.filter((item) => item.userId !== userId || !selected.has(item.id)),
          live: state.live?.userId === userId && selected.has(state.live.id) ? null : state.live,
        }));
      },

      clearLive: () => set({ live: null }),

      unreadCount: (userId) =>
        get().items.filter((n) => n.userId === userId && !n.read).length,

      forUser: (userId) =>
        get()
          .items.filter((n) => n.userId === userId)
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() -
              new Date(a.createdAt).getTime()
          ),

      setCatalogBooted: (v) =>
        set((s) => ({
          catalogSeen: { ...s.catalogSeen, catalogBooted: v },
        })),

      markMaterialSeen: (id) =>
        set((s) => ({
          catalogSeen: {
            ...s.catalogSeen,
            materials: s.catalogSeen.materials.includes(id)
              ? s.catalogSeen.materials
              : [...s.catalogSeen.materials, id],
          },
        })),

      markVideoSeen: (id) =>
        set((s) => ({
          catalogSeen: {
            ...s.catalogSeen,
            videos: s.catalogSeen.videos.includes(id)
              ? s.catalogSeen.videos
              : [...s.catalogSeen.videos, id],
          },
        })),

      markEventStartSeen: (id) =>
        set((s) => ({
          catalogSeen: {
            ...s.catalogSeen,
            eventStarts: s.catalogSeen.eventStarts.includes(id)
              ? s.catalogSeen.eventStarts
              : [...s.catalogSeen.eventStarts, id],
          },
        })),
    }),
    {
      name: "nullysh-notifications",
      version: 1,
      partialize: (s) => ({
        items: s.items,
        catalogSeen: s.catalogSeen,
      }),
    }
  )
);

/** Helpers para chamar de stores/UI sem hooks */
/** Deep-links usados ao clicar na notificação */
export function postHref(postId: string, commentId?: string | null) {
  const q = new URLSearchParams({ post: postId });
  if (commentId) q.set("comment", commentId);
  return `/app?${q.toString()}`;
}

export function notifyLike(opts: {
  postAuthorId: string;
  actorId: string;
  actorName: string;
  postId: string;
  excerpt?: string;
}) {
  return useNotificationStore.getState().push({
    userId: opts.postAuthorId,
    type: "like",
    title: "Nova curtida",
    body: `${opts.actorName} curtiu seu post${opts.excerpt ? `: “${opts.excerpt}”` : ""}`,
    href: postHref(opts.postId),
    actorId: opts.actorId,
    actorName: opts.actorName,
    dedupeKey: `like:${opts.postId}:${opts.actorId}`,
  });
}

export function notifyDislike(opts: {
  postAuthorId: string;
  actorId: string;
  actorName: string;
  postId: string;
  excerpt?: string;
}) {
  return useNotificationStore.getState().push({
    userId: opts.postAuthorId,
    type: "dislike",
    title: "Não gostou do seu post",
    body: `${opts.actorName} deu dislike no seu post${opts.excerpt ? `: “${opts.excerpt}”` : ""}`,
    href: postHref(opts.postId),
    actorId: opts.actorId,
    actorName: opts.actorName,
    dedupeKey: `dislike:${opts.postId}:${opts.actorId}`,
  });
}

export function notifyCommentLike(opts: {
  commentAuthorId: string;
  actorId: string;
  actorName: string;
  postId: string;
  commentId: string;
  excerpt?: string;
}) {
  return useNotificationStore.getState().push({
    userId: opts.commentAuthorId,
    type: "like",
    title: "Curtida no comentário",
    body: `${opts.actorName} curtiu seu comentário${opts.excerpt ? `: “${opts.excerpt}”` : ""}`,
    href: postHref(opts.postId, opts.commentId),
    actorId: opts.actorId,
    actorName: opts.actorName,
    dedupeKey: `comment-like:${opts.commentId}:${opts.actorId}`,
  });
}

export function notifyComment(opts: {
  postAuthorId: string;
  actorId: string;
  actorName: string;
  postId: string;
  commentId?: string;
  excerpt?: string;
  /** true = resposta a um comentário (não só no post) */
  isReply?: boolean;
}) {
  return useNotificationStore.getState().push({
    userId: opts.postAuthorId,
    type: "comment",
    title: opts.isReply ? "Nova resposta" : "Novo comentário",
    body: opts.isReply
      ? `${opts.actorName} respondeu seu comentário${opts.excerpt ? `: “${opts.excerpt}”` : ""}`
      : `${opts.actorName} comentou no seu post${opts.excerpt ? `: “${opts.excerpt}”` : ""}`,
    href: postHref(opts.postId, opts.commentId),
    actorId: opts.actorId,
    actorName: opts.actorName,
    dedupeKey: `comment:${opts.postId}:${opts.actorId}:${opts.commentId || Date.now() % 100000}`,
  });
}

export function notifyRepost(opts: {
  postAuthorId: string;
  actorId: string;
  actorName: string;
  postId: string;
}) {
  return useNotificationStore.getState().push({
    userId: opts.postAuthorId,
    type: "repost",
    title: "Repost",
    body: `${opts.actorName} repostou sua publicação`,
    href: postHref(opts.postId),
    actorId: opts.actorId,
    actorName: opts.actorName,
    dedupeKey: `repost:${opts.postId}:${opts.actorId}`,
  });
}

export function notifyDm(opts: {
  recipientId: string;
  actorId: string;
  actorName: string;
  preview?: string;
}) {
  return useNotificationStore.getState().push({
    userId: opts.recipientId,
    type: "dm",
    title: "Nova mensagem",
    body: opts.preview
      ? `${opts.actorName}: ${opts.preview}`
      : `${opts.actorName} te enviou uma mensagem direta`,
    href: `/app/chat?dm=${encodeURIComponent(opts.actorId)}`,
    actorId: opts.actorId,
    actorName: opts.actorName,
    dedupeKey: `dm:${opts.actorId}:${opts.recipientId}:${Math.floor(Date.now() / 15000)}`,
  });
}

export function notifyFollow(opts: {
  targetId: string;
  actorId: string;
  actorName: string;
}) {
  return useNotificationStore.getState().push({
    userId: opts.targetId,
    type: "follow",
    title: "Novo seguidor",
    body: `${opts.actorName} começou a te seguir`,
    href: `/app/u/${encodeURIComponent(opts.actorId)}`,
    actorId: opts.actorId,
    actorName: opts.actorName,
    dedupeKey: `follow:${opts.actorId}:${opts.targetId}`,
  });
}

export function notifyChatReaction(opts: {
  messageAuthorId: string;
  actorId: string;
  actorName: string;
  emoji: string;
  channelId: string;
  excerpt?: string;
}) {
  const isDm = opts.channelId.startsWith("dm_");
  const href = isDm
    ? `/app/chat?dm=${encodeURIComponent(opts.actorId)}`
    : `/app/chat?channel=${encodeURIComponent(opts.channelId)}`;

  return useNotificationStore.getState().push({
    userId: opts.messageAuthorId,
    type: "reaction",
    title: "Reação no bate-papo",
    body: `${opts.actorName} reagiu com ${opts.emoji} à sua mensagem${
      opts.excerpt ? `: “${opts.excerpt}”` : ""
    }`,
    href,
    actorId: opts.actorId,
    actorName: opts.actorName,
    dedupeKey: `chat-react:${opts.channelId}:${opts.actorId}:${opts.emoji}:${Math.floor(Date.now() / 60000)}`,
  });
}

export function notifyMaterial(opts: {
  userId: string;
  title: string;
  materialId: string;
}) {
  return useNotificationStore.getState().push({
    userId: opts.userId,
    type: "material",
    title: "Drop de material 🎁",
    body: `Novo material disponível: ${opts.title}`,
    href: `/app/materials?id=${encodeURIComponent(opts.materialId)}`,
    dedupeKey: `material:${opts.materialId}`,
  });
}

export function notifyVideo(opts: {
  userId: string;
  title: string;
  videoId: string;
}) {
  return useNotificationStore.getState().push({
    userId: opts.userId,
    type: "video",
    title: "Vídeo novo 🎬",
    body: `Acabou de sair: ${opts.title}`,
    href: `/app/videos?id=${encodeURIComponent(opts.videoId)}`,
    dedupeKey: `video:${opts.videoId}`,
  });
}

export function notifyEventStart(opts: {
  userId: string;
  title: string;
  eventId: string;
}) {
  return useNotificationStore.getState().push({
    userId: opts.userId,
    type: "event",
    title: "Evento começando ⚡",
    body: `“${opts.title}” está começando agora — entra lá!`,
    href: `/app/events?id=${encodeURIComponent(opts.eventId)}`,
    dedupeKey: `event-start:${opts.eventId}`,
  });
}
