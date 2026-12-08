begin;

alter table sandbox_feed.profiles
  add column if not exists display_name text check (char_length(display_name) between 1 and 60),
  add column if not exists username text check (username ~ '^[a-z0-9_]{3,24}$'),
  add column if not exists bio text not null default '' check (char_length(bio) <= 280),
  add column if not exists preferences jsonb not null default '{}'::jsonb;

create unique index if not exists forum_profile_username
  on sandbox_feed.profiles (username) where username is not null;

do $$
begin
  if exists (select from pg_catalog.pg_roles where rolname = 'nullysh_forum_worker') then
    grant update (display_name, username, bio, preferences) on sandbox_feed.profiles to nullysh_forum_worker;
  end if;
end
$$;

commit;
