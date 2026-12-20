-- 0012 — Multiple broker connections per user, one per trading account.
--
-- A prop trader is issued a NEW Tradovate login for every account the firm
-- hands them (and gets another one after a reset), so the original
-- "one connection per user" shape could not work. Each connection now has its
-- own id, an optional label, and points at the journal account (תיק) whose
-- trades it feeds.
--
-- Credentials stay server-only: all writes go through /api/tradovate/* with the
-- service role. The client may read its own rows for the status list.

alter table public.broker_connections drop constraint if exists broker_connections_pkey;

alter table public.broker_connections
  add column if not exists id         bigint generated always as identity,
  add column if not exists account_id bigint references public.accounts(id) on delete set null,
  add column if not exists label      text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.broker_connections'::regclass and contype = 'p'
  ) then
    alter table public.broker_connections add primary key (id);
  end if;
end $$;

create index if not exists bc_user_idx on public.broker_connections (user_id);

-- The same broker login must not be connected twice by the same user.
create unique index if not exists bc_user_login_uidx
  on public.broker_connections (user_id, broker, env, (creds->>'name'));
