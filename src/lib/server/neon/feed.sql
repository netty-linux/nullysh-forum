begin;
create schema if not exists sandbox_feed;
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'nullysh_sandbox_reader') then
    create role nullysh_sandbox_reader nologin nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'nullysh_sandbox_writer') then
    create role nullysh_sandbox_writer nologin nobypassrls;
  end if;
end $$;
grant nullysh_sandbox_reader, nullysh_sandbox_writer to current_user;

create table if not exists sandbox_feed.profiles (
  id text primary key,
  role text not null check (role in ('member', 'vip', 'admin')),
  active boolean not null default true
);

create table if not exists sandbox_feed.posts (
  id text primary key,
  author_id text not null,
  title text not null,
  vip_only boolean not null default false,
  community_id text
);

alter table sandbox_feed.posts add column if not exists author_name text not null default 'Nullysh Sandbox';
alter table sandbox_feed.posts add column if not exists created_at timestamptz not null default now();

create or replace function sandbox_feed.post_limit(actor text)
returns integer
language sql stable security definer set search_path = ''
as $$
  select case
    when not viewer.active then 0
    when viewer.role in ('vip', 'admin') then 1000
    else 200
  end
  from sandbox_feed.profiles as viewer
  where viewer.id = actor;
$$;

revoke all on function sandbox_feed.post_limit(text) from public;
grant usage on schema sandbox_feed to nullysh_sandbox_writer;
grant execute on function sandbox_feed.post_limit(text) to nullysh_sandbox_writer;
grant insert (id, author_id, title, author_name) on sandbox_feed.posts to nullysh_sandbox_writer;

create or replace function sandbox_feed.can_read(author text, vip_only boolean, community text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from sandbox_feed.profiles as viewer
    where viewer.id = nullif(pg_catalog.current_setting('sandbox_feed.viewer', true), '')
      and viewer.active
      and (
        viewer.role = 'admin'
        or viewer.id = author
        or (nullif(pg_catalog.btrim(community), '') is null and (not vip_only or viewer.role = 'vip'))
      )
  );
$$;
revoke all on function sandbox_feed.can_read(text, boolean, text) from public;
grant usage on schema sandbox_feed to nullysh_sandbox_reader;
grant select on sandbox_feed.posts to nullysh_sandbox_reader;
grant execute on function sandbox_feed.can_read(text, boolean, text) to nullysh_sandbox_reader, nullysh_sandbox_writer;
alter table sandbox_feed.posts enable row level security;
drop policy if exists visible_posts on sandbox_feed.posts;
create policy visible_posts on sandbox_feed.posts for select to nullysh_sandbox_reader
  using (sandbox_feed.can_read(author_id, vip_only, community_id));

drop policy if exists insert_own_public_post on sandbox_feed.posts;
create policy insert_own_public_post on sandbox_feed.posts for insert to nullysh_sandbox_writer
  with check (
    author_id = nullif(pg_catalog.current_setting('sandbox_feed.viewer', true), '')
    and not vip_only and community_id is null
    and pg_catalog.char_length(pg_catalog.btrim(title)) between 1 and sandbox_feed.post_limit(author_id)
  );

create table if not exists sandbox_feed.likes (
  post_id text not null references sandbox_feed.posts(id) on delete cascade,
  actor_id text not null,
  primary key (post_id, actor_id)
);

create table if not exists sandbox_feed.comments (
  id text primary key,
  post_id text not null references sandbox_feed.posts(id) on delete cascade,
  actor_id text not null,
  author_name text not null,
  body text not null check (pg_catalog.char_length(pg_catalog.btrim(body)) between 1 and 400),
  created_at timestamptz not null default now()
);
create index if not exists sandbox_feed_comments_by_post on sandbox_feed.comments (post_id, created_at desc, id);

create or replace function sandbox_feed.can_access_post(post_key text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from sandbox_feed.posts as post
    where post.id = post_key and sandbox_feed.can_read(post.author_id, post.vip_only, post.community_id)
  );
$$;
revoke all on function sandbox_feed.can_access_post(text) from public;
grant execute on function sandbox_feed.can_access_post(text) to nullysh_sandbox_reader, nullysh_sandbox_writer;

alter table sandbox_feed.likes enable row level security;
alter table sandbox_feed.comments enable row level security;
grant select on sandbox_feed.likes, sandbox_feed.comments to nullysh_sandbox_reader;
grant select (post_id, actor_id), insert (post_id, actor_id), delete on sandbox_feed.likes to nullysh_sandbox_writer;
grant insert (id, post_id, actor_id, author_name, body) on sandbox_feed.comments to nullysh_sandbox_writer;

drop policy if exists visible_post_likes on sandbox_feed.likes;
create policy visible_post_likes on sandbox_feed.likes for select to nullysh_sandbox_reader, nullysh_sandbox_writer
  using (sandbox_feed.can_access_post(post_id));
drop policy if exists insert_own_like on sandbox_feed.likes;
create policy insert_own_like on sandbox_feed.likes for insert to nullysh_sandbox_writer
  with check (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true) and sandbox_feed.can_access_post(post_id));
drop policy if exists delete_own_like on sandbox_feed.likes;
create policy delete_own_like on sandbox_feed.likes for delete to nullysh_sandbox_writer
  using (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true) and sandbox_feed.can_access_post(post_id));

drop policy if exists visible_post_comments on sandbox_feed.comments;
create policy visible_post_comments on sandbox_feed.comments for select to nullysh_sandbox_reader
  using (sandbox_feed.can_access_post(post_id));
drop policy if exists insert_own_comment on sandbox_feed.comments;
create policy insert_own_comment on sandbox_feed.comments for insert to nullysh_sandbox_writer
  with check (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true) and sandbox_feed.can_access_post(post_id));

create table if not exists sandbox_feed.reposts (
  id uuid not null default pg_catalog.gen_random_uuid() unique,
  post_id text not null references sandbox_feed.posts(id) on delete cascade,
  actor_id text not null,
  actor_name text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, actor_id)
);

alter table sandbox_feed.reposts enable row level security;
grant select on sandbox_feed.reposts to nullysh_sandbox_reader;
grant select (post_id, actor_id), insert (post_id, actor_id, actor_name), delete
  on sandbox_feed.reposts to nullysh_sandbox_writer;

drop policy if exists visible_post_reposts on sandbox_feed.reposts;
create policy visible_post_reposts on sandbox_feed.reposts for select to nullysh_sandbox_reader, nullysh_sandbox_writer
  using (sandbox_feed.can_access_post(post_id));
drop policy if exists insert_own_repost on sandbox_feed.reposts;
create policy insert_own_repost on sandbox_feed.reposts for insert to nullysh_sandbox_writer
  with check (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true) and sandbox_feed.can_access_post(post_id));
drop policy if exists delete_own_repost on sandbox_feed.reposts;
create policy delete_own_repost on sandbox_feed.reposts for delete to nullysh_sandbox_writer
  using (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true) and sandbox_feed.can_access_post(post_id));

create table if not exists sandbox_feed.saved_posts (
  post_id text not null references sandbox_feed.posts(id) on delete cascade,
  actor_id text not null,
  created_at timestamptz not null default now(),
  primary key (actor_id, post_id)
);

alter table sandbox_feed.saved_posts enable row level security;
grant select on sandbox_feed.saved_posts to nullysh_sandbox_reader;
grant select (post_id, actor_id), insert (post_id, actor_id), delete
  on sandbox_feed.saved_posts to nullysh_sandbox_writer;

drop policy if exists visible_own_saved_posts on sandbox_feed.saved_posts;
create policy visible_own_saved_posts on sandbox_feed.saved_posts for select to nullysh_sandbox_reader, nullysh_sandbox_writer
  using (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true) and sandbox_feed.can_access_post(post_id));
drop policy if exists insert_own_saved_post on sandbox_feed.saved_posts;
create policy insert_own_saved_post on sandbox_feed.saved_posts for insert to nullysh_sandbox_writer
  with check (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true) and sandbox_feed.can_access_post(post_id));
drop policy if exists delete_own_saved_post on sandbox_feed.saved_posts;
create policy delete_own_saved_post on sandbox_feed.saved_posts for delete to nullysh_sandbox_writer
  using (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true) and sandbox_feed.can_access_post(post_id));

create table if not exists sandbox_feed.follows (
  actor_id text not null references sandbox_feed.profiles(id) on delete cascade,
  target_id text not null references sandbox_feed.profiles(id) on delete cascade,
  primary key (actor_id, target_id),
  check (actor_id <> target_id)
);
create or replace function sandbox_feed.visible_post_author(post_key text)
returns text language sql stable security definer set search_path = '' as $$
  select post.author_id from sandbox_feed.posts as post
  where post.id = post_key and sandbox_feed.can_read(post.author_id, post.vip_only, post.community_id);
$$;
create or replace function sandbox_feed.can_follow_profile(target text)
returns boolean language sql stable security definer set search_path = '' as $$
  select target <> pg_catalog.current_setting('sandbox_feed.viewer', true)
    and exists (select from sandbox_feed.profiles where id = target and active)
    and exists (
      select from sandbox_feed.posts as post
      where post.author_id = target and sandbox_feed.can_read(post.author_id, post.vip_only, post.community_id)
    );
$$;
revoke all on function sandbox_feed.visible_post_author(text), sandbox_feed.can_follow_profile(text) from public;
grant execute on function sandbox_feed.visible_post_author(text) to nullysh_sandbox_writer;
grant execute on function sandbox_feed.can_follow_profile(text) to nullysh_sandbox_reader, nullysh_sandbox_writer;
alter table sandbox_feed.follows enable row level security;
grant select on sandbox_feed.follows to nullysh_sandbox_reader, nullysh_sandbox_writer;
grant insert, delete on sandbox_feed.follows to nullysh_sandbox_writer;
drop policy if exists own_follows on sandbox_feed.follows;
create policy own_follows on sandbox_feed.follows for select to nullysh_sandbox_reader, nullysh_sandbox_writer
  using (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true));
drop policy if exists insert_own_follow on sandbox_feed.follows;
create policy insert_own_follow on sandbox_feed.follows for insert to nullysh_sandbox_writer
  with check (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true) and sandbox_feed.can_follow_profile(target_id));
drop policy if exists delete_own_follow on sandbox_feed.follows;
create policy delete_own_follow on sandbox_feed.follows for delete to nullysh_sandbox_writer
  using (actor_id = pg_catalog.current_setting('sandbox_feed.viewer', true));

create table if not exists sandbox_feed.notifications (
  id uuid not null default gen_random_uuid() unique,
  actor_name text not null,
  kind text not null check (kind in ('follow', 'like', 'comment')),
  actor_id text not null references sandbox_feed.profiles(id) on delete cascade,
  recipient_id text not null references sandbox_feed.profiles(id) on delete cascade,
  subject_id text not null,
  post_id text references sandbox_feed.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (kind, actor_id, subject_id),
  check (actor_id <> recipient_id),
  check ((kind = 'follow') = (post_id is null))
);
create index if not exists sandbox_feed_notifications_by_recipient
  on sandbox_feed.notifications (recipient_id, created_at desc);
alter table sandbox_feed.notifications add column if not exists read_at timestamptz;
alter table sandbox_feed.notifications add column if not exists cleared_at timestamptz;
alter table sandbox_feed.notifications enable row level security;
grant select on sandbox_feed.notifications to nullysh_sandbox_reader, nullysh_sandbox_writer;
grant update (read_at) on sandbox_feed.notifications to nullysh_sandbox_writer;
drop policy if exists mark_own_notifications_read on sandbox_feed.notifications;
create policy mark_own_notifications_read on sandbox_feed.notifications for update to nullysh_sandbox_writer
  using (read_at is null)
  with check (read_at is not null);
drop policy if exists own_visible_notifications on sandbox_feed.notifications;
create policy own_visible_notifications on sandbox_feed.notifications as restrictive to nullysh_sandbox_reader, nullysh_sandbox_writer
  using (
    recipient_id = pg_catalog.current_setting('sandbox_feed.viewer', true)
    and sandbox_feed.can_read(recipient_id, false, null)
    and cleared_at is null
    and (post_id is null or sandbox_feed.can_access_post(post_id))
  );

drop policy if exists list_notifications on sandbox_feed.notifications;
create policy list_notifications on sandbox_feed.notifications for select to nullysh_sandbox_reader, nullysh_sandbox_writer
  using (true);

create or replace function sandbox_feed.clear_notification_history()
returns integer language sql security definer set search_path = '' as $$
  with cleared as (
    update sandbox_feed.notifications as notice
    set cleared_at = pg_catalog.statement_timestamp()
    where notice.recipient_id = pg_catalog.current_setting('sandbox_feed.viewer', true)
      and notice.cleared_at is null
      and sandbox_feed.can_read(notice.recipient_id, false, null)
    returning 1
  )
  select count(*)::int from cleared;
$$;
revoke all on function sandbox_feed.clear_notification_history() from public;
grant execute on function sandbox_feed.clear_notification_history() to nullysh_sandbox_writer;

create or replace function sandbox_feed.notification_profile(notice_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(pg_catalog.btrim(account.name), ''), notice.actor_name)
  from sandbox_feed.notifications as notice
  join sandbox_feed.profiles as actor on actor.id = notice.actor_id and actor.active
  left join public."user" as account on account.id = actor.id
  where notice.id = notice_id and notice.kind = 'follow'
    and notice.recipient_id = pg_catalog.current_setting('sandbox_feed.viewer', true)
    and notice.cleared_at is null
    and sandbox_feed.can_read(notice.recipient_id, false, null);
$$;
revoke all on function sandbox_feed.notification_profile(uuid) from public;
grant execute on function sandbox_feed.notification_profile(uuid) to nullysh_sandbox_reader;

create or replace function sandbox_feed.record_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  interaction_kind text := TG_ARGV[0];
  interaction jsonb;
  subject_key text;
  post_key text;
  actor_key text;
  recipient_key text;
begin
  if TG_OP = 'DELETE' then
    interaction := pg_catalog.to_jsonb(OLD);
  else
    interaction := pg_catalog.to_jsonb(NEW);
  end if;
  actor_key := interaction ->> 'actor_id';
  post_key := interaction ->> 'post_id';
  subject_key := coalesce(interaction ->> 'id', post_key, interaction ->> 'target_id');

  if TG_OP = 'DELETE' then
    delete from sandbox_feed.notifications
    where kind = interaction_kind and actor_id = actor_key and subject_id = subject_key;
    return OLD;
  end if;

  if interaction_kind = 'follow' then
    recipient_key := interaction ->> 'target_id';
  else
    select author_id into recipient_key from sandbox_feed.posts where id = post_key;
  end if;
  insert into sandbox_feed.notifications (kind, actor_id, recipient_id, subject_id, post_id, actor_name)
  select interaction_kind, actor_key, recipient.id, subject_key, post_key,
    coalesce(
      (select nullif(pg_catalog.btrim(account.name), '') from public."user" as account where account.id = actor_key),
      nullif(interaction ->> 'author_name', ''),
      'Membro'
    )
  from sandbox_feed.profiles as recipient
  where recipient.id = recipient_key and recipient.id <> actor_key
  on conflict do nothing;
  return NEW;
end;
$$;
revoke all on function sandbox_feed.record_notification() from public;
drop trigger if exists notify_follow on sandbox_feed.follows;
create trigger notify_follow after insert or delete on sandbox_feed.follows
  for each row execute function sandbox_feed.record_notification('follow');
drop trigger if exists notify_like on sandbox_feed.likes;
create trigger notify_like after insert or delete on sandbox_feed.likes
  for each row execute function sandbox_feed.record_notification('like');
drop trigger if exists notify_comment on sandbox_feed.comments;
create trigger notify_comment after insert or delete on sandbox_feed.comments
  for each row execute function sandbox_feed.record_notification('comment');

commit;
