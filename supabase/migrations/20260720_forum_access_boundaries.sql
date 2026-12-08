-- Apply after 20260719_post_comment_quotes.sql with the application privacy update.
-- Legacy rows remain intact. No public data is copied or backfilled.
begin;

create schema if not exists nullysh_private;
revoke all on schema nullysh_private from public, anon, authenticated;
grant usage on schema nullysh_private to authenticated;

create or replace function nullysh_private.can_read_forum_post(
  post_author uuid, post_vip boolean, post_community text
)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as viewer
    where viewer.id = (select auth.uid())
      and viewer.account_status = 'active'
      and (
        viewer.role = 'admin'
        or viewer.id = post_author
        or (
          -- There is no authoritative community membership model yet.
          nullif(pg_catalog.btrim(post_community), '') is null
          and (not post_vip or viewer.role = 'vip' or viewer.is_vip)
        )
      )
  );
$$;
revoke all on function nullysh_private.can_read_forum_post(uuid, boolean, text) from public, anon, authenticated;
grant execute on function nullysh_private.can_read_forum_post(uuid, boolean, text) to authenticated;

-- Existing elevated policies should not grant privileges to suspended admins.
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $
  select exists (
    select 1
    from public.profiles as p
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and p.account_status = 'active'
  );
$;

drop policy if exists profiles_select_all on public.profiles;
drop policy if exists profiles_select_authenticated on public.profiles;
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_self_or_admin on public.profiles
  for select to authenticated using (id = (select auth.uid()) or (select public.is_admin()));

-- A new account must not be able to choose its own role, verification, or VIP status.
create policy profiles_insert_unprivileged on public.profiles as restrictive
  for insert to authenticated with check (
    role = 'member' and not is_vip and not is_verified
    and account_status = 'active' and status_reason is null and status_updated_at is null
  );

-- Public display metadata is still served by public.profiles_public.
-- Account status is controlled by admins/backend, just like the role and VIP flag.
create or replace function public.profiles_guard_privileged_columns()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if coalesce(auth.jwt()->>'role', pg_catalog.current_setting('request.jwt.claim.role', true), '') = 'service_role'
     or public.is_admin() then
    return new;
  end if;
  new.role := old.role;
  new.is_vip := old.is_vip;
  new.is_verified := old.is_verified;
  new.account_status := old.account_status;
  new.status_reason := old.status_reason;
  new.status_updated_at := old.status_updated_at;
  return new;
end;
$$;

drop policy if exists posts_select_all on public.posts;
create policy posts_select_visible on public.posts
  for select to authenticated
  using (nullysh_private.can_read_forum_post(author_id, vip_only, community_id));

create policy posts_insert_active_actor on public.posts as restrictive
  for insert to authenticated with check (
    nullysh_private.can_read_forum_post((select auth.uid()), false, null)
  );
create policy posts_update_active_actor on public.posts as restrictive
  for update to authenticated
  using (nullysh_private.can_read_forum_post((select auth.uid()), false, null))
  with check (nullysh_private.can_read_forum_post((select auth.uid()), false, null));

drop policy if exists comments_select_all on public.comments;
create policy comments_select_visible on public.comments
  for select to authenticated
  using (exists (select 1 from public.posts as p where p.id = comments.post_id));
create policy comments_insert_visible_parent on public.comments as restrictive
  for insert to authenticated with check (
    exists (select 1 from public.posts as p where p.id = comments.post_id)
  );
create policy comments_update_visible_parent on public.comments as restrictive
  for update to authenticated
  using (exists (select 1 from public.posts as p where p.id = comments.post_id))
  with check (exists (select 1 from public.posts as p where p.id = comments.post_id));

drop policy if exists post_reposts_select_all on public.post_reposts;
create policy post_reposts_select_visible on public.post_reposts
  for select to authenticated
  using (exists (select 1 from public.posts as p where p.id = post_reposts.post_id));
create policy post_reposts_insert_visible_parent on public.post_reposts as restrictive
  for insert to authenticated with check (
    exists (select 1 from public.posts as p where p.id = post_reposts.post_id)
  );

-- Move legacy privileged implementations out of the exposed schema.
-- Wrappers retain the same RPC interface and uniformly require post visibility.
alter function public.toggle_post_like(uuid) set schema nullysh_private;
revoke all on function nullysh_private.toggle_post_like(uuid) from public, anon, authenticated;
alter function public.toggle_post_dislike(uuid) set schema nullysh_private;
revoke all on function nullysh_private.toggle_post_dislike(uuid) from public, anon, authenticated;
alter function public.toggle_comment_like(uuid) set schema nullysh_private;
revoke all on function nullysh_private.toggle_comment_like(uuid) from public, anon, authenticated;
alter function public.toggle_post_repost(uuid) set schema nullysh_private;
revoke all on function nullysh_private.toggle_post_repost(uuid) from public, anon, authenticated;

create function nullysh_private.assert_forum_post_access(post_key uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  post_author uuid;
  post_vip boolean;
  post_community text;
begin
  -- Verify access before acquiring a lock on a row that might be private.
  select p.author_id, p.vip_only, p.community_id
    into post_author, post_vip, post_community
    from public.posts as p where p.id = post_key
      and nullysh_private.can_read_forum_post(p.author_id, p.vip_only, p.community_id)
    for update;
  if not found then
    raise exception using errcode = '42501', message = 'Post unavailable.';
  end if;
end;
$$;
revoke all on function nullysh_private.assert_forum_post_access(uuid) from public, anon, authenticated;

create function public.toggle_post_like(p_post_id uuid)
returns public.posts
language plpgsql security definer set search_path = ''
as $$
begin
  perform nullysh_private.assert_forum_post_access(p_post_id);
  return nullysh_private.toggle_post_like(p_post_id);
end;
$$;
revoke all on function public.toggle_post_like(uuid) from public, anon, authenticated;
grant execute on function public.toggle_post_like(uuid) to authenticated;

create function public.toggle_post_dislike(p_post_id uuid)
returns public.posts
language plpgsql security definer set search_path = ''
as $$
begin
  perform nullysh_private.assert_forum_post_access(p_post_id);
  return nullysh_private.toggle_post_dislike(p_post_id);
end;
$$;
revoke all on function public.toggle_post_dislike(uuid) from public, anon, authenticated;
grant execute on function public.toggle_post_dislike(uuid) to authenticated;

create function public.toggle_comment_like(p_comment_id uuid)
returns public.comments
language plpgsql security definer set search_path = ''
as $$
declare parent_post uuid;
begin
  select c.post_id into parent_post from public.comments as c
    join public.posts as p on p.id = c.post_id
    where c.id = p_comment_id
      and nullysh_private.can_read_forum_post(p.author_id, p.vip_only, p.community_id)
    for update of p, c;
  perform nullysh_private.assert_forum_post_access(parent_post);
  return nullysh_private.toggle_comment_like(p_comment_id);
end;
$$;
revoke all on function public.toggle_comment_like(uuid) from public, anon, authenticated;
grant execute on function public.toggle_comment_like(uuid) to authenticated;

create function public.toggle_post_repost(p_post_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform nullysh_private.assert_forum_post_access(p_post_id);
  return nullysh_private.toggle_post_repost(p_post_id);
end;
$$;
revoke all on function public.toggle_post_repost(uuid) from public, anon, authenticated;
grant execute on function public.toggle_post_repost(uuid) to authenticated;

-- Legacy signed-object URLs: index only canonical paths generated by the old app.
-- Reject ambiguous or reused paths if any linked post is inaccessible.
create function nullysh_private.legacy_post_object_key(media_url text)
returns text
language sql immutable strict set search_path = ''
as $$
  select substring(media_url from '^https://[^/?#]+/storage/v1/object/(?:sign|public|authenticated)/posts/' ||
    '([0-9a-f-]{36}/[A-Za-z0-9_.-]{1,255})(?:[?#]|$)');
$$;
create index posts_legacy_object_key_idx
  on public.posts (nullysh_private.legacy_post_object_key(image_url))
  where image_url is not null;

create function nullysh_private.can_read_legacy_post_object(object_key text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (
      (select auth.uid())::text = pg_catalog.split_part(object_key, '/', 1)
      and nullysh_private.can_read_forum_post((select auth.uid()), false, null)
    ) or coalesce((
      select bool_and(nullysh_private.can_read_forum_post(p.author_id, p.vip_only, p.community_id))
      from public.posts as p
      where p.image_url is not null
        and nullysh_private.legacy_post_object_key(p.image_url) = object_key
        and p.author_id::text = pg_catalog.split_part(object_key, '/', 1)
    ), false);
$$;
revoke all on function nullysh_private.can_read_legacy_post_object(text) from public, anon, authenticated;
grant execute on function nullysh_private.can_read_legacy_post_object(text) to authenticated;
drop policy if exists posts_media_read_authenticated on storage.objects;
create policy posts_media_read_visible on storage.objects for select to authenticated
  using (bucket_id = 'posts' and nullysh_private.can_read_legacy_post_object(name));
commit;
