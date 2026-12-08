const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const migration = (filename) =>
  readFileSync(path.resolve(__dirname, "../../supabase/migrations", filename), "utf8");
const access = migration("20260720_forum_access_boundaries.sql");
const media = migration("20260721_enforce_approved_post_media.sql");

// These are source-level regression assertions, not live PostgreSQL/RLS tests.
test("postgres access boundaries are tied to the active actor and parent post", () => {
  assert.match(access, /viewer\.id = \(select auth\.uid\(\)\)[\s\S]*?viewer\.account_status = 'active'/);
  assert.match(access, /viewer\.role = 'admin'\s+or viewer\.id = post_author[\s\S]*?btrim\(post_community\), ''\) is null[\s\S]*?not post_vip or viewer\.role = 'vip' or viewer\.is_vip/);
  assert.match(access, /create policy posts_select_visible[\s\S]*?for select to authenticated[\s\S]*?can_read_forum_post\(author_id, vip_only, community_id\)/);
  for (const [table, prefix] of [
    ["comments", "comments"],
    ["post_reposts", "post_reposts"],
  ]) {
    assert.match(access, new RegExp(`drop policy if exists ${prefix}_select_all on public\\.${table}`));
    assert.match(access, new RegExp(`create policy ${prefix}_select_visible[^;]*?p\\.id = ${table}\\.post_id`));
    assert.match(access, new RegExp(`create policy ${prefix}_insert_visible_parent[^;]*?as restrictive[^;]*?p\\.id = ${table}\\.post_id`));
  }
});

test("raw profile data is self/admin only, and ordinary users cannot grant privileges", () => {
  assert.match(access, /drop policy if exists profiles_select_authenticated/);
  assert.match(access, /create policy profiles_select_self_or_admin[^;]*?auth\.uid\(\)[^;]*?public\.is_admin\(\)/);
  assert.match(access, /create policy profiles_insert_unprivileged[^;]*?role = 'member' and not is_vip and not is_verified/);
  for (const status of ["account_status", "status_reason", "status_updated_at"]) {
    assert.ok(access.includes(`new.${status} := old.${status};`));
  }
  assert.doesNotMatch(access, /drop view[^;]*profiles_public|revoke[^;]*profiles_public/);
});

test("existing privileged reaction RPC implementations are internal and checked before use", () => {
  for (const rpc of ["toggle_post_like", "toggle_post_dislike", "toggle_post_repost", "toggle_comment_like"]) {
    assert.ok(access.includes(`alter function public.${rpc}(uuid) set schema nullysh_private;`));
    assert.ok(access.includes(`revoke all on function nullysh_private.${rpc}(uuid) from public, anon, authenticated;`));
    const block = access.split(`create function public.${rpc}(`)[1].split("$$;")[0];
    assert.ok(block.indexOf("assert_forum_post_access(") >= 0);
    assert.ok(block.indexOf("assert_forum_post_access(") < block.indexOf(`return nullysh_private.${rpc}`));
  }
  assert.match(access, /Post unavailable\./);
  assert.match(access, /drop policy if exists posts_media_read_authenticated on storage\.objects/);
  assert.match(access, /bool_and\(nullysh_private\.can_read_forum_post/);
});

test("moderated media is bound to the same owner and one canonical reference", () => {
  assert.match(media, /object_path text primary key/);
  assert.match(media, /media_url text not null unique/);
  assert.match(media, /object_path = owner_id::text \|\| '\/moderated\/' \|\| split_part\(media_url, '\/', 5\)/);
  assert.match(media, /where approved\.media_url = new\.image_url\s+and approved\.owner_id = new\.author_id/);
  assert.match(media, /revoke all on public\.approved_post_media from public, anon, authenticated, service_role/);
  assert.match(media, /grant select, insert, delete on public\.approved_post_media to service_role/);
  assert.match(media, /posts_moderated_objects_server_only on storage\.objects as restrictive\s+for all to anon, authenticated/);
});

test("old media and text-only updates remain, unreviewed new GIFs do not publish", () => {
  assert.match(media, /check_image := new\.image_url is distinct from old\.image_url/);
  assert.match(media, /if check_image and new\.image_url is not null and not exists/);
  assert.match(media, /if check_gif and new\.gif_url is not null/);
  assert.match(media, /if new\.gif_url is null then\s+return new/);
  assert.match(media, /message = 'POST_GIF_REVIEW_UNAVAILABLE'/);
  assert.match(media, /message = 'COMMENT_GIF_REVIEW_UNAVAILABLE'/);
  assert.doesNotMatch(media, /update public\.(posts|comments)\s+set/i);
});

test("moderation throttling is server-only, atomic and bounded per minute per account", () => {
  assert.match(media, /owner_id uuid primary key/);
  assert.match(media, /pg_catalog\.clock_timestamp\(\)\) \/ 60/);
  assert.match(media, /on conflict \(owner_id\) do update/);
  assert.match(media, /rate\.utc_minute = excluded\.utc_minute and rate\.attempts < 6/);
  assert.match(media, /grant execute on function public\.consume_post_media_moderation\(uuid\) to service_role/);
});
