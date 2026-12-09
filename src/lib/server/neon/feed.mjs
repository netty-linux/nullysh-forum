import { createHash } from "node:crypto";

export async function withViewer(pool, viewer, role, run) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(role);
    await client.query("SELECT set_config('sandbox_feed.viewer', $1, true)", [viewer]);
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** @param {{ postId?: string | null, authorId?: string | null }} [destination] */
export async function readFeed(pool, viewer, savedOnly = false, followingOnly = false, destination = {}) {
  const { postId = null, authorId = null } = destination;
  return withViewer(pool, viewer, "SET LOCAL ROLE nullysh_sandbox_reader", async (client) => {
    const { rows } = await client.query(
      `SELECT post.id, post.title, post.author_id AS "authorId", post.author_name AS "authorName",
         CASE WHEN media.mime <> 'catalog/giphy' THEN '/api/moderation/media/' || media.id END AS "imageUrl",
         CASE WHEN media.mime = 'catalog/giphy' THEN media.gif_url END AS "gifUrl",
         post.created_at AS "createdAt", entry.published_at AS "entryCreatedAt",
         entry.id AS "entryId", entry.reposted_by AS "repostedBy", bookmark.post_id IS NOT NULL AS saved,
         followed.target_id IS NOT NULL AS "authorFollowed",
         sandbox_feed.can_follow_profile(post.author_id) AS "canFollowAuthor",
         (SELECT count(*)::int FROM sandbox_feed.reposts WHERE post_id = post.id) AS "repostCount",
         EXISTS (SELECT 1 FROM sandbox_feed.reposts WHERE post_id = post.id AND actor_id = $1) AS reposted,
         (SELECT count(*)::int FROM sandbox_feed.likes WHERE post_id = post.id) AS "likeCount",
         EXISTS (SELECT 1 FROM sandbox_feed.likes WHERE post_id = post.id AND actor_id = $1) AS liked,
         (SELECT count(*)::int FROM sandbox_feed.comments WHERE post_id = post.id) AS "commentCount",
         COALESCE((
           SELECT json_agg(item ORDER BY item."createdAt", item.id)
           FROM (
             SELECT id, author_name AS "authorName", body, created_at AS "createdAt"
             FROM sandbox_feed.comments WHERE post_id = post.id
             ORDER BY created_at DESC, id LIMIT 20
           ) AS item
         ), '[]'::json) AS comments
       FROM sandbox_feed.posts AS post
       LEFT JOIN sandbox_feed.post_media AS media ON media.id = post.attachment_id
       LEFT JOIN sandbox_feed.saved_posts AS bookmark ON bookmark.post_id = post.id AND bookmark.actor_id = $1
       LEFT JOIN sandbox_feed.follows AS followed ON followed.actor_id = $1 AND followed.target_id = post.author_id
       CROSS JOIN LATERAL (
         SELECT post.id AS id, NULL::text AS reposted_by, CASE WHEN $2 THEN bookmark.created_at ELSE post.created_at END AS published_at
         WHERE NOT $3 OR followed.target_id IS NOT NULL
         UNION ALL
         SELECT 'repost:' || repost.id, repost.actor_name, repost.created_at
         FROM sandbox_feed.reposts AS repost WHERE repost.post_id = post.id AND NOT $2 AND $4::text IS NULL AND $5::text IS NULL
           AND (NOT $3 OR EXISTS (
             SELECT 1 FROM sandbox_feed.follows WHERE actor_id = $1 AND target_id = repost.actor_id
           ))
       ) AS entry
       WHERE (NOT $2 OR bookmark.post_id IS NOT NULL)
         AND ($4::text IS NULL OR post.id = $4)
         AND ($2 OR $4::text IS NOT NULL OR $5::text IS NOT NULL OR sandbox_feed.filter_muted(post.author_id))
         AND ($5::text IS NULL OR post.author_id = $5)
       ORDER BY entry.published_at DESC, entry.id`,
      [viewer, savedOnly, followingOnly, postId, authorId],
    );
    return rows;
  });
}

/** @returns {Promise<Array<{ id: string, authorId: string, authorName: string, content: string, createdAt: Date, likes: number, comments: number }>>} */
export async function readDiscoveryPosts(pool, viewer) {
  return withViewer(pool, viewer, "SET LOCAL ROLE nullysh_sandbox_reader", async (client) => {
    const { rows } = await client.query(
      `SELECT post.id, post.author_id AS "authorId", post.author_name AS "authorName",
         post.title AS content, post.created_at AS "createdAt",
         (SELECT count(*)::int FROM sandbox_feed.likes WHERE post_id = post.id) AS likes,
         (SELECT count(*)::int FROM sandbox_feed.comments WHERE post_id = post.id) AS comments
       FROM sandbox_feed.posts AS post
       WHERE NOT post.vip_only AND post.community_id IS NULL AND sandbox_feed.filter_muted(post.author_id)
       ORDER BY post.created_at DESC, post.id LIMIT 200`,
    );
    return rows;
  });
}
export async function readNotifications(pool, viewer, filter = "all", includeHistoryState = false) {
  return withViewer(pool, viewer, "SET LOCAL ROLE nullysh_sandbox_reader", async (client) => {
    const { rows: [result] } = await client.query(
      `WITH visible AS (
         SELECT id, kind, actor_name AS "actorName", read_at, created_at
         FROM sandbox_feed.notifications WHERE recipient_id = $1
       )
       SELECT
         (SELECT count(*)::int FROM visible WHERE read_at IS NULL) AS "unreadCount",
         EXISTS (SELECT 1 FROM visible) AS "hasNotifications",
         COALESCE((
           SELECT json_agg(item ORDER BY item.created_at DESC, item.id)
           FROM (
             SELECT id, kind, "actorName", read_at IS NOT NULL AS read, created_at
             FROM visible
             WHERE $2 = 'all' OR ($2 = 'unread' AND read_at IS NULL) OR kind = $2
             ORDER BY created_at DESC, id LIMIT 30
           ) AS item
         ), '[]'::json) AS notifications`,
      [viewer, filter],
    );
    return {
      notifications: result.notifications.map(({ id, kind, actorName, read }) => ({ id, kind, actorName, read })),
      unreadCount: result.unreadCount,
      ...(includeHistoryState ? { hasNotifications: result.hasNotifications } : {}),
    };
  });
}

export async function readNotificationDestination(pool, viewer, id) {
  return withViewer(pool, viewer, "SET LOCAL ROLE nullysh_sandbox_reader", async (client) => {
    const { rows: [notice] } = await client.query(
      `SELECT kind, post_id AS "postId", actor_id AS "authorId",
         CASE WHEN kind = 'follow' THEN sandbox_feed.notification_profile(id) END AS "profileName"
       FROM sandbox_feed.notifications
       WHERE id = $1 AND recipient_id = $2`,
      [id, viewer],
    );
    if (!notice || (notice.kind === "follow" && !notice.profileName)) return null;
    return notice.kind === "follow"
      ? { authorId: notice.authorId, profileName: notice.profileName }
      : { postId: notice.postId };
  });
}

/** @param {string | null} [id] */
export async function markNotificationsRead(pool, viewer, id = null) {
  return withViewer(pool, viewer, "SET LOCAL ROLE nullysh_sandbox_writer", async (client) => {
    const { rowCount } = await client.query(
      "UPDATE sandbox_feed.notifications SET read_at = statement_timestamp() WHERE recipient_id = $1 AND read_at IS NULL AND ($2::uuid IS NULL OR id = $2)",
      [viewer, id],
    );
    return rowCount;
  });
}

export async function clearNotificationHistory(pool, viewer) {
  return withViewer(pool, viewer, "SET LOCAL ROLE nullysh_sandbox_writer", async (client) => {
    const { rows: [{ cleared }] } = await client.query("SELECT sandbox_feed.clear_notification_history() AS cleared");
    return cleared;
  });
}

const submissionKey = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function publishPost(pool, viewer, { text, key, attachmentId = null }) {
  if (typeof text !== "string" || typeof key !== "string" ||
      !submissionKey.test(key) || (attachmentId !== null && (typeof attachmentId !== "string" || !submissionKey.test(attachmentId)))) {
    return { status: 400, error: "Publicação inválida." };
  }

  const content = text.trim();
  const length = Array.from(content).length;
  if ((!length && !attachmentId) || length > 1000 || content.includes("\0")) {
    return { status: 400, error: "Escreva uma publicação de até 1.000 caracteres." };
  }

  const id = createHash("sha256").update(JSON.stringify([viewer.id, key])).digest("hex");
  try {
    return await withViewer(pool, viewer.id, "SET LOCAL ROLE nullysh_sandbox_writer", async (client) => {
      const { rows: [{ limit }] } = await client.query("SELECT sandbox_feed.post_limit($1) AS limit", [viewer.id]);
      if (!limit) return { status: 403, error: "Sua conta não pode publicar." };
      if (length > limit) return { status: 400, error: `Use até ${limit} caracteres.` };

      const inserted = await client.query(
        "INSERT INTO sandbox_feed.posts (id, author_id, title, author_name, attachment_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING",
        [id, viewer.id, content, viewer.name.trim().slice(0, 80) || "Membro", attachmentId],
      );
      if (!inserted.rowCount) {
        const { rows: [{ visible }] } = await client.query("SELECT sandbox_feed.can_access_post($1) AS visible", [id]);
        if (!visible) return { status: 409, error: "Esse anexo já foi publicado. Remova-o e escolha novamente." };
      }
      return { status: 201, id };
    });
  } catch (error) {
    if (error.code === "42501") return { status: 403, error: "Sua conta não pode publicar." };
    if (error.code === "23505") return { status: 409, error: "Esse anexo já foi publicado. Remova-o e escolha novamente." };
    throw error;
  }
}
export async function interactWithPost(pool, viewer, postId, action, body) {
  const toggle = action === "like" ? body.liked : action === "repost" ? body.reposted : action === "follow" ? body.followed : body.saved;
  if (action !== "comment" ? typeof toggle !== "boolean" :
    typeof body.key !== "string" || !submissionKey.test(body.key) || typeof body.text !== "string") {
    return { status: 400, error: "Interação inválida." };
  }
  const text = action === "comment" ? body.text.trim() : "";
  if (action === "comment" && (!text || Array.from(text).length > 400 || text.includes("\0"))) {
    return { status: 400, error: "Escreva um comentário de até 400 caracteres." };
  }
  const unavailable = { status: 404, error: "Publicação indisponível." };

  try {
    return await withViewer(pool, viewer.id, "SET LOCAL ROLE nullysh_sandbox_writer", async (client) => {
      const { rows: [{ visible }] } = await client.query(
        "SELECT sandbox_feed.can_access_post($1) AS visible", [postId],
      );
      if (!visible) return unavailable;
      if (action === "follow") {
        const { rows: [{ target }] } = await client.query(
          "SELECT sandbox_feed.visible_post_author($1) AS target", [postId],
        );
        if (!target) return unavailable;
        if (target === viewer.id) return { status: 400, error: "Você não pode seguir seu próprio perfil." };
        if (body.followed) {
          await client.query(
            "INSERT INTO sandbox_feed.follows (actor_id, target_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
            [viewer.id, target],
          );
        } else {
          await client.query("DELETE FROM sandbox_feed.follows WHERE actor_id = $1 AND target_id = $2", [viewer.id, target]);
        }
        return { status: 200 };
      }

      if (action === "like") {
        if (body.liked) {
          await client.query(
            "INSERT INTO sandbox_feed.likes (post_id, actor_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
            [postId, viewer.id],
          );
        } else {
          await client.query("DELETE FROM sandbox_feed.likes WHERE post_id = $1 AND actor_id = $2", [postId, viewer.id]);
        }
        return { status: 200 };
      }

      if (action === "repost") {
        if (body.reposted) {
          await client.query(
            "INSERT INTO sandbox_feed.reposts (post_id, actor_id, actor_name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
            [postId, viewer.id, viewer.name.trim().slice(0, 80) || "Membro"],
          );
        } else {
          await client.query("DELETE FROM sandbox_feed.reposts WHERE post_id = $1 AND actor_id = $2", [postId, viewer.id]);
        }
        return { status: 200 };
      }

      if (action === "save") {
        if (body.saved) {
          await client.query(
            "INSERT INTO sandbox_feed.saved_posts (post_id, actor_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
            [postId, viewer.id],
          );
        } else {
          await client.query("DELETE FROM sandbox_feed.saved_posts WHERE post_id = $1 AND actor_id = $2", [postId, viewer.id]);
        }
        return { status: 200 };
      }

      const id = createHash("sha256").update(JSON.stringify([postId, viewer.id, body.key])).digest("hex");
      await client.query(
        "INSERT INTO sandbox_feed.comments (id, post_id, actor_id, author_name, body) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING",
        [id, postId, viewer.id, viewer.name.trim().slice(0, 80) || "Membro", text],
      );
      return { status: 201, id };
    });
  } catch (error) {
    if (error.code === "42501" || error.code === "23503") return unavailable;
    throw error;
  }
}
