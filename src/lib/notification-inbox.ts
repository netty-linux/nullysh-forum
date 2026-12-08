import type { AppNotification } from "./notification-store";

const base = "https://forum.invalid";

export function safeNotificationHref(href: string | undefined) {
  const path = href?.trim() ?? "";
  if (!/^\/app(?:[/?#]|$)/.test(path) || /[\\\u0000-\u001f\u007f]/.test(path)) return;
  try {
    const url = new URL(path, base);
    if (url.origin === base && /^\/app(?:\/|$)/.test(url.pathname)) {
      return url.pathname + url.search + url.hash;
    }
  } catch { /* Invalid stored URL. */ }
}

export function notificationPostId(href: string | undefined) {
  const safe = safeNotificationHref(href);
  if (!safe) return;
  const url = new URL(safe, base);
  if (url.pathname !== "/app" && url.pathname !== "/app/") return;
  return url.searchParams.get("post") ?? undefined;
}

function canonicalPostLike(item: AppNotification) {
  if (item.type !== "like" || item.dedupeKey?.startsWith("comment-like:")) return;
  const href = safeNotificationHref(item.href);
  if (!href) return;
  const url = new URL(href, base);
  if ((url.pathname !== "/app" && url.pathname !== "/app/") || url.hash) return;
  const post = url.searchParams.get("post");
  if (!post || [...url.searchParams.keys()].length !== 1) return;
  return "/app?" + new URLSearchParams({ post }).toString();
}

export type InboxRow = {
  key: string;
  item: AppNotification;
  unreadIds: string[];
  groupedCount: number;
  canonicalHref?: string;
  actors: { id?: string; name: string }[];
  bucket: number;
};
type InboxOptions = { limit: number; today: number; timeline?: boolean };

export function buildNotificationInbox(items: readonly AppNotification[], { limit, today, timeline = false }: InboxOptions) {
  const sorted = items.map((item) => ({ item, time: Date.parse(item.createdAt) || 0 }))
    .sort((a, b) => b.time - a.time);
  const byPost = new Map<string, InboxRow>();
  const sections = [
    { label: "Conversas", items: [] as InboxRow[] },
    { label: "Hoje", items: [] as InboxRow[] },
    { label: "Anteriores", items: [] as InboxRow[] },
  ];
  if (timeline) sections.splice(0, sections.length, ...["Hoje", "Esta semana", "Este mês", "Anteriores"].map((label) => ({ label, items: [] })));
  const weekStart = new Date(today);
  weekStart.setDate(weekStart.getDate() - 6);
  const monthStart = new Date(today);
  monthStart.setDate(monthStart.getDate() - 29);
  const pendingReplies: InboxRow[] = [];
  function addActor(actors: InboxRow["actors"], item: AppNotification) {
    const name = item.actorName?.trim();
    if (name && actors.length < 2 && !actors.some((a) => item.actorId ? a.id === item.actorId : a.name === name)) {
      actors.push({ id: item.actorId, name });
    }
    return actors;
  }
  for (const { item, time } of sorted) {
    const canonicalHref = canonicalPostLike(item);
    const postKey = canonicalHref ? item.userId + ":" + canonicalHref : undefined;
    const prior = postKey ? byPost.get(postKey) : undefined;
    if (prior) {
      prior.groupedCount += 1;
      addActor(prior.actors, item);
      if (!item.read) prior.unreadIds.push(item.id);
      continue;
    }

    const bucket = timeline ? (time >= today ? 0 : time >= weekStart.getTime() ? 1 : time >= monthStart.getTime() ? 2 : 3) :
      item.type === "comment" && !item.read ? 0 : time >= today ? 1 : 2;
    const row: InboxRow = {
      key: postKey ? "post:" + postKey : "notification:" + item.id,
      item,
      unreadIds: item.read ? [] : [item.id],
      groupedCount: 1,
      actors: addActor([], item),
      canonicalHref,
      bucket,
    };
    if (postKey) byPost.set(postKey, row);
    // The existing local and DB events both use this exact title for replies.
    if (!timeline && bucket === 0 && item.title.trim().toLowerCase() === "nova resposta") pendingReplies.push(row);
    else sections[bucket].items.push(row);
  }
  sections[0].items = pendingReplies.concat(sections[0].items);
  let remaining = Math.max(0, limit);
  let rows = 0;
  const groups = sections.flatMap((section) => {
    rows += section.items.length;
    const visible = section.items.slice(0, remaining);
    remaining -= visible.length;
    return visible.length ? [{ label: section.label, items: visible }] : [];
  });
  return { groups, hasMore: rows > limit };
}
