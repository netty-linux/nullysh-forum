-- Apply with the authenticated moderation API. This changes only new or replaced
-- media. Old posts and comments are not rewritten, including legacy GIFs.
begin;

create table public.approved_post_media (
  object_path text primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  media_url text not null unique,
  mime_type text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  approved_at timestamptz not null default now(),
  constraint approved_post_media_canonical check (
    media_url ~ '^/api/moderation/media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and mime_type in ('image/png', 'image/jpeg', 'image/webp')
    and object_path = owner_id::text || '/moderated/' || split_part(media_url, '/', 5)
      || case mime_type
        when 'image/png' then '.png'
        when 'image/jpeg' then '.jpg'
        when 'image/webp' then '.webp'
      end
  )
);

alter table public.approved_post_media enable row level security;
revoke all on public.approved_post_media from public, anon, authenticated, service_role;
grant select, insert, delete on public.approved_post_media to service_role;
create index approved_post_media_owner_idx on public.approved_post_media (owner_id);
-- Omit old inline image data from the index; canonical references are short.
create index posts_approved_media_url_idx on public.posts (image_url)
  where image_url like '/api/moderation/media/%' and length(image_url) = 58;

-- Keep the verified bytes under a server-only prefix in the private posts bucket.
-- A restrictive rule also protects against future permissive Storage policies.
-- The API serves these objects via an authenticated, non-cacheable read.
update storage.buckets set public = false where id = 'posts' and public is distinct from false;
create policy posts_moderated_objects_server_only on storage.objects as restrictive
  for all to anon, authenticated
  using (bucket_id <> 'posts' or split_part(name, '/', 2) <> 'moderated')
  with check (bucket_id <> 'posts' or split_part(name, '/', 2) <> 'moderated');

create function nullysh_private.require_approved_post_media()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  check_image boolean := true;
  check_gif boolean := true;
begin
  if tg_op = 'UPDATE' then
    check_image := new.image_url is distinct from old.image_url
      or new.author_id is distinct from old.author_id;
    check_gif := new.gif_url is distinct from old.gif_url
      or new.author_id is distinct from old.author_id;
  end if;

  if check_image and new.image_url is not null and not exists (
    select 1
    from public.approved_post_media as approved
    join storage.objects as object
      on object.bucket_id = 'posts' and object.name = approved.object_path
    where approved.media_url = new.image_url
      and approved.owner_id = new.author_id
  ) then
    raise exception using errcode = '23514', message = 'POST_MEDIA_APPROVAL_REQUIRED';
  end if;

  -- A GIF search result alone does not prove the submitted animation was reviewed.
  if check_gif and new.gif_url is not null then
    raise exception using errcode = '23514', message = 'POST_GIF_REVIEW_UNAVAILABLE';
  end if;
  return new;
end;
$$;
revoke all on function nullysh_private.require_approved_post_media() from public, anon, authenticated;
create trigger require_approved_post_media
  before insert or update of author_id, image_url, gif_url
  on public.posts for each row execute function nullysh_private.require_approved_post_media();

create function nullysh_private.reject_unreviewed_comment_gif()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.gif_url is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.gif_url is not distinct from old.gif_url
      and new.author_id is not distinct from old.author_id
      and new.post_id is not distinct from old.post_id then
      return new;
    end if;
  end if;
  raise exception using errcode = '23514', message = 'COMMENT_GIF_REVIEW_UNAVAILABLE';
end;
$$;
revoke all on function nullysh_private.reject_unreviewed_comment_gif() from public, anon, authenticated;
create trigger reject_unreviewed_comment_gif
  before insert or update of author_id, post_id, gif_url
  on public.comments for each row execute function nullysh_private.reject_unreviewed_comment_gif();

-- A single bounded counter row per account. Rejected images also consume attempts.
create table nullysh_private.post_media_moderation_rate (
  owner_id uuid primary key references public.profiles (id) on delete cascade,
  utc_minute bigint not null,
  attempts integer not null check (attempts between 1 and 6)
);
alter table nullysh_private.post_media_moderation_rate enable row level security;
revoke all on nullysh_private.post_media_moderation_rate from public, anon, authenticated;

create function public.consume_post_media_moderation(p_owner_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  minute_bucket bigint := floor(extract(epoch from pg_catalog.clock_timestamp()) / 60)::bigint;
  consumed integer;
begin
  if coalesce(auth.jwt()->>'role', pg_catalog.current_setting('request.jwt.claim.role', true), '') <> 'service_role'
    or not exists (
      select 1 from public.profiles as p
      where p.id = p_owner_id and p.account_status = 'active'
    ) then
    return false;
  end if;

  insert into nullysh_private.post_media_moderation_rate as rate (owner_id, utc_minute, attempts)
    values (p_owner_id, minute_bucket, 1)
    on conflict (owner_id) do update
      set utc_minute = excluded.utc_minute,
          attempts = case when rate.utc_minute = excluded.utc_minute then rate.attempts + 1 else 1 end
    where rate.utc_minute < excluded.utc_minute
      or (rate.utc_minute = excluded.utc_minute and rate.attempts < 6)
    returning attempts into consumed;
  return consumed is not null;
end;
$$;
revoke all on function public.consume_post_media_moderation(uuid) from public, anon, authenticated, service_role;
grant execute on function public.consume_post_media_moderation(uuid) to service_role;
commit;
