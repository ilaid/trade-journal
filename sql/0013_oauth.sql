-- 0013 — OAuth connections.
--
-- With OAuth the trader never hands us their Tradovate password: they log in on
-- a NinjaTrader-hosted page and we store the tokens that come back. Access
-- tokens last 80 minutes and refresh tokens 26 hours, so a connection has to be
-- refreshed at least daily or the trader has to authorise again.

alter table public.broker_connections
  add column if not exists auth_type          text not null default 'password',  -- password | oauth
  add column if not exists refresh_token      text,
  add column if not exists refresh_expires_at timestamptz;

-- A short-lived row per authorisation attempt. It carries who started the flow
-- (the callback arrives from Tradovate with no session of ours) and which תיק
-- the new connection should feed. Server-only: no RLS policies, so the service
-- role is the only reader.
create table if not exists public.oauth_states (
  state      text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  account_id bigint references public.accounts(id) on delete set null,
  label      text,
  env        text not null default 'live',
  created_at timestamptz not null default now()
);

alter table public.oauth_states enable row level security;

create index if not exists oauth_states_created_idx on public.oauth_states (created_at);
