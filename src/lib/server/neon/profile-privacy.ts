import type { Pool } from "pg";

export type PrivacySettings = {
  blocked: string[];
  muted: string[];
  words: string[];
};

export async function readPrivacy(pool: Pool, id: string): Promise<PrivacySettings> {
  const [edges, words] = await Promise.all([
    pool.query<{ target_id: string; kind: "block" | "mute" }>(
      "SELECT target_id, kind FROM sandbox_feed.privacy_edges WHERE actor_id = $1 ORDER BY target_id",
      [id],
    ),
    pool.query<{ word: string }>("SELECT word FROM sandbox_feed.hidden_words WHERE actor_id = $1 ORDER BY word", [id]),
  ]);
  return {
    blocked: edges.rows.filter((edge) => edge.kind === "block").map((edge) => edge.target_id),
    muted: edges.rows.filter((edge) => edge.kind === "mute").map((edge) => edge.target_id),
    words: words.rows.map(({ word }) => word),
  };
}

export async function updatePrivacy(pool: Pool, id: string, input: Record<string, unknown>) {
  const { kind, enabled } = input;
  if (typeof enabled !== "boolean") return 400;
  if (kind === "word") {
    if (typeof input.value !== "string") return 400;
    const word = input.value.trim().replace(/\s+/gu, " ");
    if (!/[\p{L}\p{N}]/u.test(word) || word.length > 60 || word.includes("\0")) return 400;
    if (!enabled) {
      await pool.query("DELETE FROM sandbox_feed.hidden_words WHERE actor_id = $1 AND word = $2", [id, word]);
      return 200;
    }
    await pool.query(
      `INSERT INTO sandbox_feed.hidden_words (actor_id, word)
         SELECT $1, $2 WHERE (SELECT count(*) FROM sandbox_feed.hidden_words WHERE actor_id = $1) < 40
         ON CONFLICT DO NOTHING`, [id, word],
    );
    return 200;
  }
  if (kind !== "block" && kind !== "mute") return 400;
  const target = input.value;
  if (typeof target !== "string" || target === id || !/^[a-zA-Z0-9_-]{1,128}$/.test(target)) return 400;
  if (!enabled) {
    await pool.query("DELETE FROM sandbox_feed.privacy_edges WHERE actor_id = $1 AND target_id = $2 AND kind = $3", [id, target, kind]);
    return 200;
  }
  await pool.query(
    `INSERT INTO sandbox_feed.privacy_edges (actor_id, target_id, kind)
       SELECT $1, id, $3 FROM sandbox_feed.profiles WHERE id = $2 AND active
       ON CONFLICT DO NOTHING`, [id, target, kind],
  );
  return 200;
}

export function filterHidden<T extends { title: string }>(entries: T[], words: string[]) {
  const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const needles = words.map(normalize).filter(Boolean).map((word) => " " + word + " ");
  return entries.filter(({ title }) => {
    const haystack = " " + normalize(title) + " ";
    return !needles.some((needle) => haystack.includes(needle));
  });
}
