"use client";

import { forumSettingsFor, showForumNotificationPopup, useForumSettings, visibleForumNotification } from "@/lib/forum-settings";
import { FORUM_FEATURES } from "@/lib/forum-features";
import { useAuth } from "@/hooks/use-auth";
import { Avatar } from "@/components/ui/avatar";
import { useAuthStore } from "@/lib/auth-store";
import { useBlockStore } from "@/lib/block-store";
import { exploreThumbnail } from "@/lib/explore-filters";
import { useForumStore } from "@/lib/forum-store";
import { useSocialStore } from "@/lib/social-store";
import { type AppNotification, type NotificationType, useNotificationStore } from "@/lib/notification-store";
import { buildNotificationInbox, notificationPostId, safeNotificationHref, type InboxRow } from "@/lib/notification-inbox";
import { formatRelative } from "@/lib/utils";
import { Icon } from "@astryxdesign/core/Icon";
import {
  ArchiveBoxIcon, ArrowPathRoundedSquareIcon, BellIcon, BellSlashIcon, CalendarIcon,
  ChatBubbleOvalLeftEllipsisIcon, EnvelopeIcon, FaceSmileIcon, FilmIcon, HandThumbDownIcon,
  HeartIcon, TrashIcon, UserPlusIcon,
} from "@heroicons/react/24/outline";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { useNotificationSync } from "./use-notification-sync";
import styles from "./notifications-center.module.css";

const pageSize = 24;
const inboxFilters = { all: "Todas", following: "Pessoas que você segue", comments: "Comentários", followers: "Seguidores", unread: "Não lidas" } as const;
type InboxFilter = keyof typeof inboxFilters;
const typeIcons: Record<NotificationType, typeof BellIcon> = {
  like: HeartIcon,
  dislike: HandThumbDownIcon,
  comment: ChatBubbleOvalLeftEllipsisIcon,
  repost: ArrowPathRoundedSquareIcon,
  dm: EnvelopeIcon,
  follow: UserPlusIcon,
  reaction: FaceSmileIcon,
  material: ArchiveBoxIcon,
  video: FilmIcon,
  event: CalendarIcon,
};

// Older activity records may still carry a decorative emoji before the title.
const decorativePrefix = /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200D\uFE0F\s]+/u;
function notificationTitle(item: AppNotification) {
  return item.title.trimStart().replace(decorativePrefix, "").trim() || "Nova atividade";
}
function notificationBody(item: AppNotification) {
  // Reaction type already has its own SVG. Do not strip emojis from quoted user text.
  return item.type === "reaction"
    ? item.body.replace(/(reagiu) com [^\p{L}]+(?= à sua mensagem)/u, "$1")
    : item.body;
}

function resolveHref(notification: AppNotification) {
  const href = safeNotificationHref(notification.href);
  if (href) return href;
  if (notification.type === "follow" && notification.actorId) return "/app/u/" + encodeURIComponent(notification.actorId);
  if (FORUM_FEATURES.chat && ["dm", "reaction"].includes(notification.type) && notification.actorId) {
    return "/app/chat?dm=" + encodeURIComponent(notification.actorId);
  }
  return "/app";
}

function visibleInForum(item: AppNotification) {
  const path = (item.href?.trim() ?? "").toLowerCase();
  if (!FORUM_FEATURES.chat && (item.type === "dm" || /^\/app\/chat(?:[/?#]|$)/.test(path) || (item.type === "reaction" && !path))) return false;
  if (!FORUM_FEATURES.savedPosts && /^\/app\/saved(?:[/?#]|$)/.test(path)) return false;
  return !["material", "video", "event"].includes(item.type) &&
    !/^\/(?:pricing|app\/(?:communities|events|materials|mentorship|nullpass|nullysh-pay|trails|videos))(?:[/?#]|$)/.test(path);
}

function IconBadge({ type }: { type: NotificationType }) {
  return <span className={styles.typeIcon} data-notification-symbol={type} aria-hidden>
    <Icon icon={typeIcons[type] ?? BellIcon} color="inherit" className={styles.glyph} aria-hidden />
  </span>;
}

export function NotificationsCenter() {
  const { user } = useAuth();
  return user ? <NotificationInbox key={user.id} userId={user.id} /> : null;
}

function NotificationInbox({ userId }: { userId: string }) {
  const router = useRouter();
  const titleId = useId();
  const panelId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const items = useNotificationStore((s) => s.items);
  const people = useAuthStore((s) => s.users);
  const posts = useForumStore((s) => s.posts);
  const edges = useSocialStore((s) => s.follows);
  const follow = useSocialStore((s) => s.follow);
  const blocks = useBlockStore((s) => s.blocks);
  const denied = useMemo(() => new Set(blocks.flatMap((edge) =>
    edge.blockerId === userId ? [edge.blockedId] : edge.blockedId === userId ? [edge.blockerId] : [])), [blocks, userId]);
  const following = useMemo(() => new Set(edges.filter((edge) => edge.followerId === userId).map((edge) => edge.followingId)), [edges, userId]);
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const preferences = useForumSettings((s) => forumSettingsFor(s.byAccount, userId));
  const live = useNotificationStore((s) => s.live);
  const markRead = useNotificationStore((s) => s.markRead);
  const markAllRead = useNotificationStore((s) => s.markAllRead);
  const clearForUser = useNotificationStore((s) => s.clearForUser);
  const clearLive = useNotificationStore((s) => s.clearLive);
  const { sync, refresh } = useNotificationSync(userId, live?.userId === userId ? live.id : undefined);
  const [open, setOpen] = useState(false);
  const postsById = useMemo(() => open ? new Map(posts.map((post) => [post.id, post])) : null, [open, posts]);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [limit, setLimit] = useState(pageSize);
  const [confirmClear, setConfirmClear] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [retryReadIds, setRetryReadIds] = useState<string[]>([]);

  const { mine, unread } = useMemo(() => {
    const mine = items.filter((item) => item.userId === userId && (!item.actorId || !denied.has(item.actorId)) && visibleInForum(item) && visibleForumNotification(preferences, item.type));
    return { mine, unread: mine.filter((item) => !item.read) };
  }, [items, preferences, userId, denied]);
  const selected = useMemo(() => {
    if (filter === "unread") return unread;
    if (filter === "comments") return mine.filter((item) => item.type === "comment");
    if (filter === "followers") return mine.filter((item) => item.type === "follow");
    if (filter === "following") return mine.filter((item) => item.actorId && following.has(item.actorId));
    return mine;
  }, [filter, following, mine, unread]);
  const { groups, hasMore } = useMemo(() => {
    if (!open) return { groups: [], hasMore: false };
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return buildNotificationInbox(selected, { limit, today: now.getTime(), timeline: true });
  }, [limit, open, selected]);

  const pendingRead = retryReadIds.length > 0 && unread.some((item) => retryReadIds.includes(item.id));

  function openPanel() {
    setFilter("all");
    setLimit(pageSize);
    setMessage("");
    setConfirmClear(false);
    if (live?.userId === userId) clearLive();
    const element = dialog.current;
    if (!element?.open) element?.showModal();
    setOpen(true);
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }));
  }

  function closePanel() {
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function navigate(item: AppNotification, group?: InboxRow) {
    if (group && group.groupedCount > 1) {
      if (group.unreadIds.length) {
        void markAllRead(userId, group.unreadIds).catch(() => {
          setRetryReadIds((previous) => [...new Set([...previous, ...group.unreadIds])]);
        });
      }
    } else markRead(item.id);
    if (live?.userId === userId) clearLive();
    if (dialog.current?.open) closePanel();
    router.push(group?.canonicalHref ?? resolveHref(item));
  }

  async function retryGroupedRead() {
    if (working) return;
    const ids = retryReadIds;
    setWorking(true);
    try {
      await markAllRead(userId, ids);
      const sent = new Set(ids);
      setRetryReadIds((previous) => previous.filter((id) => !sent.has(id)));
    } catch { /* The notifications remain unread, so the retry stays visible. */ }
    finally {
      setWorking(false);
      if (dialog.current?.open) title.current?.focus({ preventScroll: true });
    }
  }

  function choose(next: InboxFilter) {
    setFilter(next);
    setLimit(pageSize);
    scroll.current?.scrollTo(0, 0);
  }

  async function bulk(action: "read" | "clear") {
    if (working) return;
    const ids = (action === "read" ? unread : mine).map((item) => item.id);
    setWorking(true);
    setMessage("");
    try {
      if (action === "read") await markAllRead(userId, ids);
      else {
        await clearForUser(userId, ids);
        setConfirmClear(false);
      }
    } catch {
      setMessage(action === "read" ? "Não foi possível marcar as notificações. Tente novamente." : "Não foi possível limpar o histórico. Tente novamente.");
    } finally { setWorking(false); title.current?.focus({ preventScroll: true }); }
  }

  const toast = !open && live?.userId === userId && (!live.actorId || !denied.has(live.actorId)) && visibleInForum(live) && showForumNotificationPopup(preferences, live.type) ? live : null;

  return (
    <>
      <button ref={trigger} type="button" className={styles.trigger} data-unread={unread.length > 0}
        aria-label={unread.length ? "Notificações, " + unread.length + (unread.length === 1 ? " não lida" : " não lidas") : "Notificações"}
        aria-haspopup="dialog" aria-controls={panelId} aria-expanded={open} onClick={openPanel}>
        <Icon icon={BellIcon} color="inherit" className={styles.triggerGlyph} aria-hidden />
        {unread.length > 0 && <span className={styles.count} aria-hidden>{Math.min(unread.length, 99)}{unread.length > 99 ? "+" : ""}</span>}
      </button>

      <dialog ref={dialog} id={panelId} aria-labelledby={titleId} className={styles.dialog} data-notification-panel
        onCancel={(event) => { event.preventDefault(); closePanel(); }}
        onClick={(event) => { if (event.target === event.currentTarget) closePanel(); }}>
        {open && <div className={styles.shell}>
          <header className={styles.header}>
            <div className={styles.headCopy}>
              <h2 id={titleId} ref={title} tabIndex={-1}>Notificações</h2>
              {unread.length > 0 && <p>{unread.length === 1 ? "1 não lida" : unread.length + " não lidas"}</p>}
            </div>
            {unread.length > 0 && <button type="button" className={styles.tool} title="Marcar todas como lidas"
              aria-label="Marcar todas como lidas" disabled={working} onClick={() => void bulk("read")}><Icon icon="checkDouble" color="inherit" className={styles.glyph} aria-hidden /></button>}
            <button type="button" className={styles.tool} aria-label="Fechar notificações" onClick={closePanel}><Icon icon="close" color="inherit" className={styles.glyph} aria-hidden /></button>
          </header>

          <div className={styles.filter} role="group" aria-label="Filtrar notificações">
            {(Object.entries(inboxFilters) as [InboxFilter, string][]).map(([key, label]) => (
              <button key={key} type="button" aria-label={key === "following" ? label : undefined} aria-pressed={filter === key} onClick={() => choose(key)}>{key === "following" ? "Seguindo" : label}</button>
            ))}
          </div>

          {message && <p role="alert" className={styles.error}>{message}</p>}
          {pendingRead && <div className={styles.error} role="status">Não foi possível marcar as curtidas como lidas.
            <button type="button" className={styles.textButton} disabled={working} onClick={() => void retryGroupedRead()}>Tentar novamente</button>
          </div>}
          {sync === "error" && <div className={styles.error} role="status">Não foi possível atualizar.
            <button type="button" className={styles.textButton} onClick={refresh}>Tentar novamente</button>
          </div>}

          <div className={styles.list} ref={scroll} aria-busy={sync === "loading"}>
            {groups.length ? groups.map((group) => (
              <section key={group.label} aria-label={group.label} className={styles.group}>
                <h3>{group.label}</h3>
                <ul>{group.items.map((row) => {
                  const { item, groupedCount } = row;
                  const isUnread = row.unreadIds.length > 0;
                  const actorId = item.actorId ?? "";
                  const actorName = item.actorName?.trim() ?? "";
                  const body = notificationBody(item);
                  const actorInBody = Boolean(actorName && (body === actorName || body.startsWith(actorName + " ")));
                  const targetId = notificationPostId(row.canonicalHref ?? item.href);
                  const post = targetId ? postsById?.get(targetId) : undefined;
                  const preview = post && !post.vipOnly && !post.communityId && !denied.has(post.authorId)
                    ? exploreThumbnail(post.imageUrl) : null;
                  const canFollowBack = item.type === "follow" && actorId && actorId !== userId &&
                    peopleById.has(actorId) && !denied.has(actorId) && !following.has(actorId);
                  return (
                    <li key={row.key} className={styles.activityRow}>
                      <button type="button" className={styles.row} data-new={isUnread} onClick={() => navigate(item, row)}>
                        {row.actors.length ? <span className={styles.avatarStack} data-stacked={row.actors.length > 1} aria-hidden="true">
                          {row.actors.map((actor) => {
                            const src = actor.id ? exploreThumbnail(peopleById.get(actor.id)?.avatarUrl) : null;
                            return <Avatar key={actor.id || actor.name} name={actor.name} src={src} size="sm" className={styles.actorAvatar} />;
                          })}
                          <IconBadge type={item.type} />
                        </span> : <IconBadge type={item.type} />}
                        <span className={styles.rowCopy}>
                          <span className={styles.activityText}>
                            {groupedCount > 1 ? row.actors.length === groupedCount && row.actors.length === 2
                              ? <><strong>{row.actors.map((actor) => actor.name).join(" e ")}</strong> curtiram sua publicação.</>
                              : row.actors.length ? <><strong>{row.actors[0].name}</strong> e mais {groupedCount - 1} {groupedCount === 2 ? "pessoa curtiram" : "pessoas curtiram"} sua publicação.</>
                                : <strong>{groupedCount} curtidas na sua postagem</strong>
                              : actorInBody ? <><strong>{actorName}</strong>{body.slice(actorName.length)}</>
                                : <><strong>{notificationTitle(item)}</strong>{body && body !== notificationTitle(item) && <> {body}</>}</>}
                            {" "}<time className={styles.time} dateTime={item.createdAt}>{formatRelative(item.createdAt)}</time>
                          </span>
                          {isUnread && <span className="sr-only">{row.unreadIds.length === 1 ? "Não lida" : row.unreadIds.length + " não lidas"}</span>}
                        </span>
                        {preview && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img className={styles.previewThumb} src={preview} alt="" width={42} height={42} loading="lazy" decoding="async" />
                        )}
                        {isUnread && <span className={styles.pip} aria-hidden="true" />}
                      </button>
                      {canFollowBack && <button type="button" className={styles.followBack}
                        aria-label={"Seguir também: " + (actorName || peopleById.get(actorId)?.name || "perfil")}
                        onClick={() => {
                          if (useBlockStore.getState().isEitherBlocked(userId, actorId)) return;
                          const result = follow(userId, actorId);
                          if (!result.ok) setMessage(result.error);
                          else title.current?.focus({ preventScroll: true });
                        }}>Seguir também</button>}
                    </li>
                  );
                })}</ul>
              </section>
            )) : <div className={styles.empty}>
              <span className={styles.emptyMark} aria-hidden>
                <Icon icon={filter === "unread" ? "checkDouble" : BellSlashIcon} color="inherit" className={styles.glyph} aria-hidden />
              </span>
              <p><strong>{sync === "loading" ? "Buscando notificações…" : filter === "unread" ? "Nenhuma não lida" : filter === "all" ? "Nenhuma notificação ainda" : "Nenhuma notificação neste filtro"}</strong>
                {filter === "all" && sync !== "loading" && <small>Curtidas, comentários e novos seguidores aparecem aqui.</small>}</p>
            </div>}
            {hasMore && <button type="button" className={styles.more} onClick={() => setLimit((v) => v + pageSize)}>Ver mais</button>}
          </div>

          {mine.length > 0 && <footer className={styles.footer}>
            {confirmClear ? <>
              <span>Apagar as notificações desta lista?</span>
              <button type="button" className={styles.textButton} disabled={working} onClick={() => setConfirmClear(false)}>Cancelar</button>
              <button type="button" className={styles.danger} disabled={working} onClick={() => void bulk("clear")}>Apagar</button>
            </> : <button type="button" className={styles.textButton} onClick={() => setConfirmClear(true)}>
              <Icon icon={TrashIcon} color="inherit" className={styles.footerGlyph} aria-hidden /> Limpar histórico
            </button>}
          </footer>}
        </div>}
      </dialog>

      {toast && <div className={styles.toast}>
        <button type="button" className={styles.toastAction} onClick={() => navigate(toast)}>
          <IconBadge type={toast.type} /><span className={styles.rowCopy}><strong className={styles.rowTitle}>{notificationTitle(toast)}</strong>
            {toast.body && <span className={styles.body}>{notificationBody(toast)}</span>}</span>
        </button>
        <button type="button" className={styles.tool} onClick={clearLive} aria-label="Dispensar alerta"><Icon icon="close" color="inherit" className={styles.glyph} aria-hidden /></button>
      </div>}
    </>
  );
}
