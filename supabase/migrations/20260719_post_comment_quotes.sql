-- Keep only the canonical pointer. Names and comment contents are not copied.
begin;
alter table public.posts
  add column if not exists quoted_post_id uuid,
  add column if not exists quoted_comment_id uuid;

create or replace function public.check_post_comment_quote()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.quoted_post_id is null and new.quoted_comment_id is null then
    return new;
  end if;

  if new.quoted_post_id is null or new.quoted_post_id = new.id
    or not exists (
      select 1
      from public.posts as p
      where p.id = new.quoted_post_id
        and not p.vip_only
        and nullif(p.community_id, '') is null
        and (new.quoted_comment_id is null or exists (
          select 1 from public.comments as c
          where c.id = new.quoted_comment_id and c.post_id = p.id
        ))
    ) then
    raise exception using errcode = '23514', message = 'A origem da resposta não está mais disponível.';
  end if;
  return new;
end;
$$;

drop trigger if exists check_post_comment_quote on public.posts;
create trigger check_post_comment_quote
before insert or update of quoted_post_id, quoted_comment_id
on public.posts for each row execute function public.check_post_comment_quote();
commit;
