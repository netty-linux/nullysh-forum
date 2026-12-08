begin;

create table if not exists sandbox_feed.profile_media (
  profile_id text not null references sandbox_feed.profiles(id),
  kind text not null check (kind in ('avatar','banner')),
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  bytes bytea not null check (octet_length(bytes) between 1 and 524288),
  primary key (profile_id, kind)
);
create table if not exists sandbox_feed.privacy_edges (
  actor_id text not null references sandbox_feed.profiles(id),
  target_id text not null references sandbox_feed.profiles(id),
  kind text not null check (kind in ('block','mute')),
  primary key (actor_id, target_id, kind),
  check (actor_id <> target_id)
);
create index if not exists privacy_edges_target on sandbox_feed.privacy_edges(target_id, actor_id);
create table if not exists sandbox_feed.hidden_words (
  actor_id text not null references sandbox_feed.profiles(id),
  word text not null check (char_length(word) between 1 and 60),
  primary key (actor_id, word)
);

create or replace function sandbox_feed.is_blocked_between(first_id text, second_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select from sandbox_feed.privacy_edges e where e.kind = 'block' and
      ((e.actor_id = first_id and e.target_id = second_id) or (e.actor_id = second_id and e.target_id = first_id))
  );
$$;
revoke all on function sandbox_feed.is_blocked_between(text,text) from public;

create or replace function sandbox_feed.can_read(author text, vip_only boolean, community text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select from sandbox_feed.profiles as viewer
    where viewer.id = nullif(pg_catalog.current_setting('sandbox_feed.viewer', true), '')
      and viewer.active
      and not sandbox_feed.is_blocked_between(viewer.id, author)
      and (
        viewer.role = 'admin' or viewer.id = author
        or (nullif(pg_catalog.btrim(community), '') is null and (not vip_only or viewer.role = 'vip'))
      )
  );
$$;

create or replace function sandbox_feed.filter_muted(target text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select from sandbox_feed.privacy_edges e
    where e.actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true) and e.target_id = target and e.kind = 'mute'
  );
$$;
revoke all on function sandbox_feed.filter_muted(text) from public;
grant execute on function sandbox_feed.filter_muted(text) to nullysh_sandbox_reader;

create or replace function sandbox_feed.unlink_blocked_accounts()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'block' then
    delete from sandbox_feed.follows f
      where (f.actor_id = new.actor_id and f.target_id = new.target_id)
         or (f.actor_id = new.target_id and f.target_id = new.actor_id);
  end if;
  return new;
end;
$$;
revoke all on function sandbox_feed.unlink_blocked_accounts() from public;
create or replace trigger unlink_blocked_accounts after insert on sandbox_feed.privacy_edges
  for each row execute function sandbox_feed.unlink_blocked_accounts();

do $$
begin
  if exists (select from pg_catalog.pg_roles where rolname = 'nullysh_forum_worker') then
    grant select, insert, update, delete on sandbox_feed.profile_media to nullysh_forum_worker;
    grant select, insert, delete on sandbox_feed.privacy_edges, sandbox_feed.hidden_words to nullysh_forum_worker;
    grant execute on function sandbox_feed.is_blocked_between(text,text) to nullysh_forum_worker;
  end if;
end
$$;

commit;
