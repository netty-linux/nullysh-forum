import { requestModeratedPostImage } from "@/lib/post-image-moderation-client";
/**
 * Posts multi-user no Supabase.
 * UI ainda usa o tipo `Post` / `Comment` do app; este módulo é a borda DB ↔ domínio.
 */

import { normalizeCommentQuote, type CommentQuote } from "@/lib/comment-quote";
import { lightenGifUrl } from "@/lib/gif-optimize";
import { normalizePostMusic, postMusicToJson } from "@/lib/post-music";
import type { Comment, Post, PostMusic } from "@/lib/types";
import { initials } from "@/lib/utils";
import { getSupabaseBrowser } from "./client";
import { isSupabaseConfigured } from "./config";
import type { PostRow, PostWithAuthorRow } from "./database.types";

export type CommentRow = {
  id: string;
  post_id: string;
  author_id: string;
  author_name: string;
  author_avatar: string;
  author_avatar_url?: string | null;
  content: string;
  created_at: string;
  gif_url?: string | null;
  parent_id?: string | null;
  reply_to_name?: string | null;
  reply_to_author_id?: string | null;
  liked_by?: string[] | null;
};

function rowToPost(row: PostWithAuthorRow | PostRow & { gif_url?: string | null }): Post {
  const profile =
    "profiles" in row && row.profiles ? row.profiles : null;
  const authorName = profile?.name || row.author_name || "Membro";
  const authorAvatar =
    profile?.avatar || row.author_avatar || initials(authorName) || "U";
  const authorAvatarUrl =
    profile?.avatar_url ?? row.author_avatar_url ?? null;
  const rawGif =
    "gif_url" in row
      ? ((row as { gif_url?: string | null }).gif_url ?? null)
      : null;
  // Fallback: GIFs gravados em image_url antes da migration gif_url
  const imageLooksLikeGif =
    !rawGif &&
    !!row.image_url &&
    /giphy\.com|tenor\.com|\.gif(\?|$)/i.test(row.image_url);
  const gifUrlRaw = rawGif || (imageLooksLikeGif ? row.image_url : null);
  // Posts antigos com /giphy.gif viram 200w.webp no client
  const gifUrl = gifUrlRaw ? lightenGifUrl(gifUrlRaw) : null;
  const imageUrl = gifUrl ? null : row.image_url;

  const musicRaw =
    "music" in row ? (row as PostRow).music : null;

  return {
    id: row.id,
    authorId: row.author_id,
    authorName,
    authorAvatar,
    authorAvatarUrl,
    communityId: row.community_id || undefined,
    communityName: row.community_name || undefined,
    title: row.title || undefined,
    content: row.content || "",
    quotedComment: normalizeCommentQuote({ postId: row.quoted_post_id, commentId: row.quoted_comment_id }),
    imageUrl,
    gifUrl,
    location: row.location,
    music: normalizePostMusic(musicRaw),
    type: (["discussion", "news", "tutorial", "announcement"].includes(
      String(row.type)
    )
      ? row.type
      : "discussion") as Post["type"],
    likes: row.likes ?? 0,
    dislikes:
      typeof (row as PostRow).dislikes === "number"
        ? ((row as PostRow).dislikes as number)
        : Array.isArray((row as PostRow).disliked_by)
          ? ((row as PostRow).disliked_by as string[]).length
          : 0,
    comments: row.comments_count ?? 0,
    likedBy: Array.isArray(row.liked_by)
      ? row.liked_by.map(String)
      : [],
    dislikedBy: Array.isArray((row as PostRow).disliked_by)
      ? ((row as PostRow).disliked_by as string[]).map(String)
      : [],
    savedBy: [],
    createdAt: row.created_at,
    vipOnly: !!row.vip_only,
  };
}

export function rowToComment(row: CommentRow): Comment {
  return {
    id: row.id,
    postId: row.post_id,
    authorId: row.author_id,
    authorName: row.author_name,
    authorAvatar: row.author_avatar || "U",
    content: row.content || "",
    createdAt: row.created_at,
    likedBy: Array.isArray(row.liked_by) ? row.liked_by.map(String) : [],
    parentId: row.parent_id ?? null,
    replyToName: row.reply_to_name ?? null,
    replyToAuthorId: row.reply_to_author_id ?? null,
    gifUrl: row.gif_url ?? null,
  };
}

const POST_WITH_AUTHOR = "*,profiles:author_id(id,name,avatar,avatar_url)";
export const REMOTE_POST_PAGE_SIZE = 20;

export type RemotePostCursor = { createdAt: string; id: string };

function cursorFilter({ createdAt, id }: RemotePostCursor) {
  // PostgREST or() is a raw filter. Only accept schema-valid timestamp/uuid
  // literals; the cursor is derived from returned rows, never the URL.
  const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/i;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!timestamp.test(createdAt) || !Number.isFinite(Date.parse(createdAt)) || !uuid.test(id)) {
    throw new Error("Cursor de postagens inválido.");
  }
  return "created_at.lt." + createdAt + ",and(created_at.eq." + createdAt + ",id.lt." + id + ")";
}

async function readRemotePostRows(limit: number, cursor?: RemotePostCursor, signal?: AbortSignal) {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabaseBrowser();
  if (!supabase) throw new Error("Conexão com o fórum indisponível.");

  const filter = cursor && cursorFilter(cursor);
  function query(client: NonNullable<typeof supabase>, select: string) {
    let q = client.from("posts").select(select)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);
    if (filter) q = q.or(filter);
    if (signal) q = q.abortSignal(signal);
    return q;
  }

  let result = await query(supabase, POST_WITH_AUTHOR);
  // Older deployments may lack the embed relationship or selected profile
  // columns. Don't double traffic on authentication, abort or network errors.
  if (result.error && ["PGRST200", "PGRST201", "42703"].includes(result.error.code) && !signal?.aborted) {
    result = await query(supabase, "*");
  }
  if (result.error || !result.data) throw new Error("Não foi possível carregar as postagens.");
  return result.data as unknown as PostWithAuthorRow[];
}

/** Stable, paired keyset cursor. Look ahead one row without rendering it. */
export async function fetchRemotePostPage(cursor?: RemotePostCursor, signal?: AbortSignal) {
  const rows = await readRemotePostRows(REMOTE_POST_PAGE_SIZE + 1, cursor, signal);
  const visible = rows.slice(0, REMOTE_POST_PAGE_SIZE);
  const last = visible.at(-1);
  return {
    posts: visible.map(rowToPost),
    nextCursor: rows.length > visible.length && last
      ? { createdAt: last.created_at, id: last.id }
      : null,
  };
}

/** Kept for legacy callers and used only with explicit limits. */
export async function fetchRemotePosts(limit = 80): Promise<Post[]> {
  return (await readRemotePostRows(limit)).map(rowToPost);
}

/** Direct links are not limited by the initial feed window. RLS still applies. */
export async function fetchRemotePostById(postId: string): Promise<Post | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseBrowser();
  if (!supabase) throw new Error("Conexão com o fórum indisponível.");

  const { data, error } = await supabase.from("posts").select("*").eq("id", postId).maybeSingle();
  if (error) throw new Error("Não foi possível carregar a postagem.");
  return data ? rowToPost(data as PostRow) : null;
}

export async function fetchRemoteCommentThread(quote: CommentQuote): Promise<Comment[]> {
  const supabase = getSupabaseBrowser();
  if (!isSupabaseConfigured() || !supabase || !quote.commentId) return [];
  async function byId(client: NonNullable<typeof supabase>, id: string) {
    const { data, error } = await client.from("comments").select("*").eq("post_id", quote.postId).eq("id", id).maybeSingle();
    if (error) throw new Error("Não foi possível carregar a resposta de origem.");
    return data ? rowToComment(data as CommentRow) : null;
  }
  const target = await byId(supabase, quote.commentId);
  if (!target) return [];
  if (!target.parentId) return [target];
  const parent = await byId(supabase, target.parentId);
  return parent ? [parent, target] : [];
}

export async function fetchRemoteComments(
  postIds?: string[]
): Promise<Comment[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabaseBrowser();
  if (!supabase) throw new Error("Conexão com o fórum indisponível.");

  let q = supabase
    .from("comments")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(500);

  if (postIds && postIds.length > 0) {
    q = q.in("post_id", postIds);
  }

  const { data, error } = await q;
  if (error) {
    throw new Error("Não foi possível carregar os comentários.");
  }
  return ((data || []) as CommentRow[]).map(rowToComment);
}

export type CreateRemotePostInput = {
  quotedComment?: CommentQuote | null;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorAvatarUrl?: string | null;
  content: string;
  imageUrl?: string | null;
  gifUrl?: string | null;
  location?: string | null;
  music?: PostMusic | null;
  type?: Post["type"];
  communityId?: string;
  communityName?: string;
  vipOnly?: boolean;
  hashtag?: string | null;
  title?: string;
};

export async function insertRemotePost(
  input: CreateRemotePostInput
): Promise<{ ok: true; post: Post } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não configurado" };
  }
  const supabase = getSupabaseBrowser();
  if (!supabase) {
    return { ok: false, error: "Cliente Supabase indisponível" };
  }

  const content = input.content.trim();
  // Nunca persistir original Giphy pesado — reescreve p/ 200w.webp
  const gifUrl = input.gifUrl?.trim()
    ? lightenGifUrl(input.gifUrl.trim())
    : null;
  if (gifUrl) return { ok: false, error: "GIFs aguardam verificação de mídia no servidor. Remova o GIF para publicar; seu rascunho foi mantido." };
  const imageUrl = input.imageUrl ?? null;
  const music = normalizePostMusic(input.music);
  const quote = normalizeCommentQuote(input.quotedComment);
  if (input.quotedComment && !quote) return { ok: false, error: "A origem da resposta é inválida." };
  if (!content && !gifUrl && !imageUrl && !music && !quote?.commentId) {
    return { ok: false, error: "Conteúdo vazio" };
  }

  const insert: Record<string, unknown> = {
    author_id: input.authorId,
    author_name: input.authorName,
    author_avatar: input.authorAvatar || "U",
    author_avatar_url: input.authorAvatarUrl ?? null,
    community_id: input.communityId ?? null,
    community_name: input.communityName ?? null,
    title: input.title?.trim() || null,
    content: content || " ",
    image_url: gifUrl ? null : imageUrl,
    gif_url: gifUrl,
    location: input.location?.trim() || null,
    type: input.type ?? "discussion",
    likes: 0,
    comments_count: 0,
    liked_by: [] as string[],
    vip_only: !!input.vipOnly,
    hashtag: input.hashtag?.replace(/^#/, "").toLowerCase() || null,
  };
  if (quote) {
    insert.quoted_post_id = quote.postId;
    if (quote.commentId) insert.quoted_comment_id = quote.commentId;
  }
  if (music) {
    insert.music = postMusicToJson(music);
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) {
    return {
      ok: false,
      error: "Sessão Supabase ausente. Saia e entre de novo.",
    };
  }
  if (imageUrl && !gifUrl) {
    const moderation = await requestModeratedPostImage(imageUrl, session.access_token);
    if (!moderation.ok) return moderation;
    insert.image_url = moderation.imageUrl;
  }
  if (session.user.id !== input.authorId) {
    insert.author_id = session.user.id;
  }

  const { data, error } = await supabase
    .from("posts")
    .insert(insert)
    .select("*")
    .single();

  if (error || !data) {
    console.error("[posts] insertRemotePost", error);

    if (quote && (error?.code === "PGRST204" || error?.code === "42703") && /quoted_(?:post|comment)_id/.test(error.message || "")) {
      return { ok: false, error: "Citações ainda não estão disponíveis no servidor. Seu rascunho foi mantido." };
    }

    // Retry sem music se coluna ainda não migrada
    if (
      music &&
      (error?.message?.includes("music") ||
        error?.code === "PGRST204" ||
        /column .*music/i.test(error?.message || ""))
    ) {
      console.warn(
        "[posts] coluna posts.music ausente — aplique supabase/migrations/20260712_p1i_post_music.sql. Publicando com música só no client."
      );
      delete insert.music;
      const retryMusic = await supabase
        .from("posts")
        .insert(insert)
        .select("*")
        .single();
      if (retryMusic.data) {
        return {
          ok: true,
          post: {
            ...rowToPost(retryMusic.data as PostRow),
            music, // client ainda vê a música localmente até a migration
          },
        };
      }
    }

    // Retry sem gif_url se coluna ainda não existir — grava GIF em image_url
    // para o feed ainda exibir a mídia até aplicar a migration P1.b.
    if (
      gifUrl &&
      (error?.message?.includes("gif_url") ||
        error?.code === "PGRST204" ||
        /column .*gif_url/i.test(error?.message || ""))
    ) {
      delete insert.gif_url;
      insert.image_url = gifUrl;
      const retry = await supabase
        .from("posts")
        .insert(insert)
        .select("*")
        .single();
      if (retry.data) {
        const post = rowToPost(retry.data as PostRow);
        return {
          ok: true,
          post: { ...post, gifUrl, imageUrl: null },
        };
      }
      return {
        ok: false,
        error:
          (retry.error?.message || error?.message || "Falha ao publicar") +
          " — aplique supabase/migrations/20260712_p1b_social_interactions.sql",
      };
    }
    const hint =
      error?.code === "42501" ||
      /row-level security|RLS/i.test(error?.message || "")
        ? " (RLS: confira se o profile existe e author_id = auth.uid())"
        : "";
    return {
      ok: false,
      error: (error?.message || "Falha ao publicar no Supabase") + hint,
    };
  }

  const post = rowToPost(data as PostRow & { gif_url?: string });
  // Garante música no objeto de retorno mesmo se o select omitir o campo
  // (schema cache desatualizado) — o autor acabou de enviar.
  if (music && !post.music) {
    return { ok: true, post: { ...post, music } };
  }
  return { ok: true, post };
}

export function mapPostRow(row: PostRow): Post {
  return rowToPost(row);
}

export async function deleteRemotePost(
  postId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não configurado" };
  }
  const supabase = getSupabaseBrowser();
  if (!supabase) {
    return { ok: false, error: "Cliente Supabase indisponível" };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) {
    return {
      ok: false,
      error: "Sessão Supabase ausente. Saia e entre de novo.",
    };
  }

  const { error, count } = await supabase
    .from("posts")
    .delete({ count: "exact" })
    .eq("id", postId);

  if (error) {
    console.error("[posts] deleteRemotePost", error);
    const hint =
      error.code === "42501" || /row-level security|RLS/i.test(error.message)
        ? " (RLS: só o autor ou admin pode apagar)"
        : "";
    return { ok: false, error: error.message + hint };
  }

  if (count === 0) {
    console.warn("[posts] deleteRemotePost: 0 rows affected", postId);
  }

  return { ok: true };
}

/** Toggle like via RPC (atualiza liked_by + likes + notifica dono). */
export async function toggleRemotePostLike(
  postId: string
): Promise<{ ok: true; post: Post } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não configurado" };
  }
  const supabase = getSupabaseBrowser();
  if (!supabase) {
    return { ok: false, error: "Cliente Supabase indisponível" };
  }

  const { data, error } = await supabase.rpc("toggle_post_like", {
    p_post_id: postId,
  });

  if (error || !data) {
    console.error("[posts] toggleRemotePostLike", error);
    return {
      ok: false,
      error: error?.message || "Falha ao curtir",
    };
  }

  return { ok: true, post: rowToPost(data as PostRow & { gif_url?: string }) };
}

/** Toggle dislike via RPC (atualiza disliked_by + notifica dono). */
export async function toggleRemotePostDislike(
  postId: string
): Promise<{ ok: true; post: Post } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não configurado" };
  }
  const supabase = getSupabaseBrowser();
  if (!supabase) {
    return { ok: false, error: "Cliente Supabase indisponível" };
  }

  const { data, error } = await supabase.rpc("toggle_post_dislike", {
    p_post_id: postId,
  });

  if (error || !data) {
    console.error("[posts] toggleRemotePostDislike", error);
    return {
      ok: false,
      error: error?.message || "Falha ao dar dislike",
    };
  }

  return { ok: true, post: rowToPost(data as PostRow & { gif_url?: string }) };
}

/** Toggle curtida em comentário + notifica o autor do comentário. */
export async function toggleRemoteCommentLike(
  commentId: string
): Promise<{ ok: true; comment: Comment } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não configurado" };
  }
  const supabase = getSupabaseBrowser();
  if (!supabase) {
    return { ok: false, error: "Cliente Supabase indisponível" };
  }

  const { data, error } = await supabase.rpc("toggle_comment_like", {
    p_comment_id: commentId,
  });

  if (error || !data) {
    console.error("[posts] toggleRemoteCommentLike", error);
    return {
      ok: false,
      error: error?.message || "Falha ao curtir comentário",
    };
  }

  return { ok: true, comment: rowToComment(data as CommentRow) };
}

export type RemoteRepost = {
  id: string;
  postId: string;
  userId: string;
  userName: string;
  createdAt: string;
};

export async function fetchRemoteReposts(
  postIds?: string[],
  signal?: AbortSignal
): Promise<RemoteRepost[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabaseBrowser();
  if (!supabase) throw new Error("Conexão com o fórum indisponível.");

  let q = supabase
    .from("post_reposts")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);

  if (postIds && postIds.length > 0) {
    q = q.in("post_id", postIds);
  }

  if (signal) q = q.abortSignal(signal);
  const { data, error } = await q;
  if (error || !data) {
    throw new Error("Não foi possível carregar as repostagens.");
  }

  return (data as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    postId: String(r.post_id),
    userId: String(r.user_id),
    userName: String(r.user_name || "Membro"),
    createdAt: String(r.created_at),
  }));
}

export async function toggleRemoteRepost(
  postId: string
): Promise<
  | {
      ok: true;
      reposted: boolean;
      count: number;
      repost?: RemoteRepost;
    }
  | { ok: false; error: string }
> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não configurado" };
  }
  const supabase = getSupabaseBrowser();
  if (!supabase) {
    return { ok: false, error: "Cliente Supabase indisponível" };
  }

  const { data, error } = await supabase.rpc("toggle_post_repost", {
    p_post_id: postId,
  });

  if (error || !data) {
    console.error("[posts] toggleRemoteRepost", error);
    return {
      ok: false,
      error: error?.message || "Falha ao repostar",
    };
  }

  const j = data as Record<string, unknown>;
  const reposted = !!j.reposted;
  return {
    ok: true,
    reposted,
    count: Number(j.count ?? 0),
    repost:
      reposted && j.id
        ? {
            id: String(j.id),
            postId: String(j.post_id || postId),
            userId: String(j.user_id),
            userName: String(j.user_name || "Membro"),
            createdAt: String(j.created_at || new Date().toISOString()),
          }
        : undefined,
  };
}

export type CreateRemoteCommentInput = {
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  content: string;
  gifUrl?: string | null;
  parentId?: string | null;
  replyToName?: string | null;
  replyToAuthorId?: string | null;
};

export async function insertRemoteComment(
  input: CreateRemoteCommentInput
): Promise<{ ok: true; comment: Comment } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não configurado" };
  }
  const supabase = getSupabaseBrowser();
  if (!supabase) {
    return { ok: false, error: "Cliente Supabase indisponível" };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) {
    return { ok: false, error: "Sessão Supabase ausente." };
  }

  const content = input.content.trim();
  const gifUrl = input.gifUrl?.trim()
    ? lightenGifUrl(input.gifUrl.trim())
    : null;
  if (gifUrl) return { ok: false, error: "GIFs em comentários aguardam verificação de mídia no servidor. Você ainda pode enviar texto." };
  if (!content && !gifUrl) {
    return { ok: false, error: "Comentário vazio" };
  }

  const insert: Record<string, unknown> = {
    post_id: input.postId,
    author_id: session.user.id,
    author_name: input.authorName,
    author_avatar: input.authorAvatar || "U",
    content: content || "",
    gif_url: gifUrl,
    parent_id: input.parentId || null,
    reply_to_name: input.replyToName || null,
    reply_to_author_id: input.replyToAuthorId || null,
    liked_by: [],
  };

  const { data, error } = await supabase
    .from("comments")
    .insert(insert)
    .select("*")
    .single();

  if (error || !data) {
    console.error("[posts] insertRemoteComment", error);
    // Colunas gif/thread ainda não migradas: tenta insert mínimo
    if (
      error?.message?.includes("gif_url") ||
      error?.message?.includes("parent_id") ||
      error?.code === "PGRST204"
    ) {
      const minimal = {
        post_id: input.postId,
        author_id: session.user.id,
        author_name: input.authorName,
        author_avatar: input.authorAvatar || "U",
        content:
          content ||
          (gifUrl ? "[GIF]" : ""),
      };
      const retry = await supabase
        .from("comments")
        .insert(minimal)
        .select("*")
        .single();
      if (retry.data) {
        const comment = rowToComment(retry.data as CommentRow);
        return {
          ok: true,
          comment: {
            ...comment,
            gifUrl: gifUrl ?? comment.gifUrl,
            parentId: input.parentId ?? null,
            replyToName: input.replyToName ?? null,
            replyToAuthorId: input.replyToAuthorId ?? null,
          },
        };
      }
    }
    return {
      ok: false,
      error:
        (error?.message || "Falha ao comentar") +
        " — confira se a migration P1.b foi aplicada no Supabase",
    };
  }

  return { ok: true, comment: rowToComment(data as CommentRow) };
}

export type RemoteNotification = {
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
};

export async function fetchRemoteNotifications(
  userId: string
): Promise<RemoteNotification[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabaseBrowser();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("notifications")
    .select("id,user_id,type,title,body,href,actor_id,actor_name,read,created_at,dedupe_key")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(80);

  if (error || !data) throw new Error("Não foi possível carregar as notificações.");

  return (data as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    type: String(r.type),
    title: String(r.title),
    body: String(r.body || ""),
    href: String(r.href || "/app"),
    actorId: r.actor_id ? String(r.actor_id) : undefined,
    actorName: r.actor_name ? String(r.actor_name) : undefined,
    read: !!r.read,
    createdAt: String(r.created_at),
    dedupeKey: r.dedupe_key ? String(r.dedupe_key) : undefined,
  }));
}

export async function markRemoteNotificationsRead(userId: string, ids: readonly string[]): Promise<void> {
  const supabase = getSupabaseBrowser();
  if (!supabase || !ids.length) return;
  const { error } = await supabase
    .from("notifications")
    .update({ read: true })
    .eq("user_id", userId)
    .eq("read", false)
    .in("id", ids);
  if (error) throw new Error("Não foi possível marcar as notificações como lidas.");
}

export async function clearRemoteNotifications(userId: string, ids: readonly string[]): Promise<void> {
  const supabase = getSupabaseBrowser();
  if (!supabase || !ids.length) return;
  const { error } = await supabase.from("notifications").delete().eq("user_id", userId).in("id", ids);
  if (error) throw new Error("Não foi possível limpar o histórico.");
}

export async function deleteRemoteComment(
  commentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: "Supabase não configurado" };
  }
  const supabase = getSupabaseBrowser();
  if (!supabase) {
    return { ok: false, error: "Cliente Supabase indisponível" };
  }

  const { error } = await supabase
    .from("comments")
    .delete()
    .eq("id", commentId);

  if (error) {
    console.error("[posts] deleteRemoteComment", error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}
