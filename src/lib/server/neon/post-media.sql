begin;

create table if not exists sandbox_feed.post_media (
  id uuid primary key,
  owner_id text not null references sandbox_feed.profiles(id),
  mime text not null check (mime in ('image/png','image/jpeg','image/webp','catalog/giphy')),
  bytes bytea,
  sha256 text,
  gif_url text,
  created_at timestamptz not null default now(),
  check ((mime = 'catalog/giphy' and bytes is null and sha256 is null and gif_url is not null and
          gif_url ~ '^https://(media[0-9]*|i)\.giphy\.com/media/[A-Za-z0-9/_?=.&%-]+$') or
         (mime <> 'catalog/giphy' and gif_url is null and bytes is not null and sha256 is not null and octet_length(bytes) between 1 and 4194304 and
          sha256 ~ '^[a-f0-9]{64}$'))
);
create index if not exists post_media_owner on sandbox_feed.post_media(owner_id, created_at);
alter table sandbox_feed.posts add column if not exists attachment_id uuid references sandbox_feed.post_media(id);
grant insert (attachment_id) on sandbox_feed.posts to nullysh_sandbox_writer;
drop policy if exists insert_own_public_post on sandbox_feed.posts;
create policy insert_own_public_post on sandbox_feed.posts for insert to nullysh_sandbox_writer
  with check (
    author_id = nullif(pg_catalog.current_setting('sandbox_feed.viewer', true), '')
    and not vip_only and community_id is null
    and sandbox_feed.post_limit(author_id) > 0
    and (pg_catalog.char_length(pg_catalog.btrim(title)) > 0 or attachment_id is not null)
    and pg_catalog.char_length(pg_catalog.btrim(title)) <= sandbox_feed.post_limit(author_id)
  );
create unique index if not exists post_media_single_post on sandbox_feed.posts(attachment_id) where attachment_id is not null;

alter table sandbox_feed.post_media enable row level security;
drop policy if exists visible_post_media on sandbox_feed.post_media;
create policy visible_post_media on sandbox_feed.post_media for select to nullysh_sandbox_reader using (
  sandbox_feed.can_read(owner_id, false, null)
  and (owner_id = pg_catalog.current_setting('sandbox_feed.viewer', true)
       or exists (select from sandbox_feed.posts p where p.attachment_id = post_media.id))
);
grant select on sandbox_feed.post_media to nullysh_sandbox_reader;

create or replace function sandbox_feed.check_post_attachment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.attachment_id is not null and not exists (
    select from sandbox_feed.post_media m where m.id = new.attachment_id and m.owner_id = new.author_id
  ) then
    raise exception 'Unapproved or foreign attachment' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function sandbox_feed.check_post_attachment() from public;
drop trigger if exists approved_post_attachment on sandbox_feed.posts;
create trigger approved_post_attachment before insert or update of attachment_id, author_id
  on sandbox_feed.posts for each row execute function sandbox_feed.check_post_attachment();

create table if not exists sandbox_feed.post_media_allowance (
  owner_id text primary key references sandbox_feed.profiles(id),
  window_start timestamptz not null default now(),
  attempts integer not null default 1 check (attempts between 1 and 6)
);
create or replace function sandbox_feed.consume_media_allowance(actor text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare accepted boolean;
begin
  if not exists (select from sandbox_feed.profiles where id = actor and active) then return false; end if;
  insert into sandbox_feed.post_media_allowance as a (owner_id) values (actor)
  on conflict (owner_id) do update set
    attempts = case when a.window_start <= now() - interval '1 minute' then 1 else a.attempts + 1 end,
    window_start = case when a.window_start <= now() - interval '1 minute' then now() else a.window_start end
  where a.window_start <= now() - interval '1 minute' or a.attempts < 6
  returning true into accepted;
  return coalesce(accepted, false);
end;
$$;
revoke all on function sandbox_feed.consume_media_allowance(text) from public;
do $$ begin
  if exists (select from pg_catalog.pg_roles where rolname = 'nullysh_forum_worker') then
    grant select, insert, delete on sandbox_feed.post_media to nullysh_forum_worker;
    drop policy if exists worker_post_media on sandbox_feed.post_media;
    create policy worker_post_media on sandbox_feed.post_media to nullysh_forum_worker using (true) with check (true);
    grant execute on function sandbox_feed.consume_media_allowance(text) to nullysh_forum_worker;
  end if;
end $$;
commit;
