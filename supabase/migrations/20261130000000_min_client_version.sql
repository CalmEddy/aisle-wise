-- Refuses saves from app builds that are too old. Safe to run more than once.
--
-- Every request from the app carries its sync protocol in the
-- 'x-aisle-wise-protocol' header (builds from before this check send none,
-- which counts as 0). While a build's protocol is below the minimum below,
-- the database refuses its saves (error AW426) and the app tells its owner to
-- reload. Reading still works. SQL run in the Supabase editor is never refused.
--
-- The minimum starts at 0, so running this changes nothing. After the newest
-- app is deployed, raise it to shut out older builds:
--     update public.app_config set value = 1 where key = 'min_client_protocol';
-- Lower it again to let them back in.
create table if not exists public.app_config (
  key text primary key,
  value int not null
);
alter table public.app_config enable row level security; -- no policies, and no table access: only SQL run here changes it
revoke all on public.app_config from anon, authenticated;
insert into public.app_config (key, value) values ('min_client_protocol', 0) on conflict do nothing;

create or replace function public.min_client_protocol() returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.app_config where key = 'min_client_protocol'), 0)
$$;
revoke all on function public.min_client_protocol() from public;
grant execute on function public.min_client_protocol() to anon, authenticated;

create or replace function public.docs_client_version() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  headers text := current_setting('request.headers', true);
  client int;
begin
  if headers is null or headers = '' then return new; end if; -- not from the app (SQL editor, maintenance)
  begin
    client := coalesce((headers::json ->> 'x-aisle-wise-protocol')::int, 0);
  exception when others then
    client := 0;
  end;
  if client < public.min_client_protocol() then
    raise exception 'This version of Aisle Wise is out of date. Reload the app to update.' using errcode = 'AW426';
  end if;
  return new;
end $$;

drop trigger if exists docs_client_version on public.docs;
create trigger docs_client_version before insert or update on public.docs
for each row execute function public.docs_client_version();
