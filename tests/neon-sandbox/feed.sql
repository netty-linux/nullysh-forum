insert into sandbox_feed.profiles (id, role) values ('fixture-author', 'member') on conflict do nothing;

insert into sandbox_feed.posts (id, author_id, title, vip_only, community_id) values
  ('public', 'fixture-author', 'Publicação pública de teste', false, null),
  ('vip', 'fixture-author', 'Publicação VIP de teste', true, null),
  ('community', 'fixture-author', 'Publicação da comunidade de teste', false, 'fixture-community')
on conflict (id) do nothing;
create or replace function sandbox_feed.signal_notification_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_notify('nullysh_sandbox_notifications', '');
  return null;
end;
$$;
drop trigger if exists signal_notification_change on sandbox_feed.notifications;
create trigger signal_notification_change after insert or update or delete on sandbox_feed.notifications
  for each statement execute function sandbox_feed.signal_notification_change();
drop trigger if exists signal_post_visibility_change on sandbox_feed.posts;
create trigger signal_post_visibility_change after update or delete on sandbox_feed.posts
  for each statement execute function sandbox_feed.signal_notification_change();
drop trigger if exists signal_profile_access_change on sandbox_feed.profiles;
create trigger signal_profile_access_change after update or delete on sandbox_feed.profiles
  for each statement execute function sandbox_feed.signal_notification_change();

create or replace function sandbox_feed.signal_feed_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_notify('nullysh_sandbox_feed', '');
  return null;
end;
$$;
do $$
declare
  relation text;
begin
  foreach relation in array array['posts', 'likes', 'comments', 'reposts', 'saved_posts', 'follows', 'profiles'] loop
    execute pg_catalog.format('drop trigger if exists signal_feed_change on sandbox_feed.%I', relation);
    execute pg_catalog.format(
      'create trigger signal_feed_change after insert or update or delete on sandbox_feed.%I for each row execute function sandbox_feed.signal_feed_change()',
      relation
    );
  end loop;
end;
$$;


create or replace function sandbox_feed.signal_post_access_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_notify('nullysh_sandbox_post_access', pg_catalog.json_build_object('postId', OLD.id)::text);
  return null;
end;
$$;
drop trigger if exists signal_post_access_update on sandbox_feed.posts;
create trigger signal_post_access_update after update on sandbox_feed.posts
  for each row when (
    OLD.author_id is distinct from NEW.author_id
    or OLD.vip_only is distinct from NEW.vip_only
    or OLD.community_id is distinct from NEW.community_id
  )
  execute function sandbox_feed.signal_post_access_change();
drop trigger if exists signal_post_access_delete on sandbox_feed.posts;
create trigger signal_post_access_delete after delete on sandbox_feed.posts
  for each row execute function sandbox_feed.signal_post_access_change();

create or replace function sandbox_feed.signal_viewer_access_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_notify('nullysh_sandbox_post_access', pg_catalog.json_build_object('viewerId', OLD.id)::text);
  return null;
end;
$$;
drop trigger if exists signal_viewer_access_update on sandbox_feed.profiles;
create trigger signal_viewer_access_update after update on sandbox_feed.profiles
  for each row when (OLD.active is distinct from NEW.active or OLD.role is distinct from NEW.role)
  execute function sandbox_feed.signal_viewer_access_change();
drop trigger if exists signal_viewer_access_delete on sandbox_feed.profiles;
create trigger signal_viewer_access_delete after delete on sandbox_feed.profiles
  for each row execute function sandbox_feed.signal_viewer_access_change();
