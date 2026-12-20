-- 0014 — Rule guard: the self-imposed rules of a trading account, and a lock
-- that stops the trader loosening them in the middle of a bad day.
--
-- The lock is enforced here rather than in the UI on purpose. A rule you can
-- click away the moment it hurts is not a rule, and the client is the one
-- place the trader can always reach.

alter table public.accounts
  add column if not exists max_contracts       int,       -- most contracts in one trade
  add column if not exists allowed_sizes       text[],    -- {'micro','mini'}; null = any
  add column if not exists allowed_instruments text[],    -- {'NQ','ES'};      null = any
  add column if not exists session_start       time,      -- allowed trading window, exchange-local
  add column if not exists session_end         time,
  add column if not exists trading_days        int[],     -- 0=Sunday … 6=Saturday; null = any
  add column if not exists risk_per_trade      numeric,   -- most $ to lose on one trade
  add column if not exists weekly_loss_limit   numeric,
  add column if not exists max_trades_day      int,
  add column if not exists max_trades_week     int,
  add column if not exists rules_locked_until  date;

comment on column public.accounts.rules_locked_until is
  'While this date is today or later, the rule columns may only be tightened, and this date may only move further out.';

-- A cap of NULL means "no cap", which is the loosest setting of all.
create or replace function public.rule_looser_num(old_v numeric, new_v numeric)
returns boolean language sql immutable as $$
  select case
    when new_v is null then old_v is not null
    when old_v is null then false
    else new_v > old_v
  end;
$$;

-- An allowlist of NULL means "everything is allowed". Loosening is permitting
-- anything the old list did not.
create or replace function public.rule_looser_txt(old_v text[], new_v text[])
returns boolean language sql immutable as $$
  select case
    when new_v is null then old_v is not null
    when old_v is null then false
    else exists (select 1 from unnest(new_v) x where x <> all(old_v))
  end;
$$;

create or replace function public.rule_looser_int(old_v int[], new_v int[])
returns boolean language sql immutable as $$
  select case
    when new_v is null then old_v is not null
    when old_v is null then false
    else exists (select 1 from unnest(new_v) x where x <> all(old_v))
  end;
$$;

create or replace function public.accounts_enforce_rule_lock()
returns trigger language plpgsql as $$
declare
  bad text[] := '{}';
begin
  -- Not locked, or the lock has run out: nothing to defend.
  if old.rules_locked_until is null or old.rules_locked_until < current_date then
    return new;
  end if;

  if new.rules_locked_until is null or new.rules_locked_until < old.rules_locked_until then
    bad := bad || 'rules_locked_until'::text;
  end if;

  if public.rule_looser_num(old.daily_loss_limit,  new.daily_loss_limit)  then bad := bad || 'daily_loss_limit'::text;  end if;
  if public.rule_looser_num(old.daily_loss_pct,    new.daily_loss_pct)    then bad := bad || 'daily_loss_pct'::text;    end if;
  if public.rule_looser_num(old.weekly_loss_limit, new.weekly_loss_limit) then bad := bad || 'weekly_loss_limit'::text; end if;
  if public.rule_looser_num(old.risk_per_trade,    new.risk_per_trade)    then bad := bad || 'risk_per_trade'::text;    end if;
  if public.rule_looser_num(old.max_contracts,     new.max_contracts)     then bad := bad || 'max_contracts'::text;     end if;
  if public.rule_looser_num(old.max_trades_day,    new.max_trades_day)    then bad := bad || 'max_trades_day'::text;    end if;
  if public.rule_looser_num(old.max_trades_week,   new.max_trades_week)   then bad := bad || 'max_trades_week'::text;   end if;

  if public.rule_looser_txt(old.allowed_sizes,       new.allowed_sizes)       then bad := bad || 'allowed_sizes'::text;       end if;
  if public.rule_looser_txt(old.allowed_instruments, new.allowed_instruments) then bad := bad || 'allowed_instruments'::text; end if;
  if public.rule_looser_int(old.trading_days,        new.trading_days)        then bad := bad || 'trading_days'::text;        end if;

  -- Widening the session window — starting earlier or finishing later — is
  -- loosening just as much as raising a dollar cap.
  if old.session_start is not null and (new.session_start is null or new.session_start < old.session_start) then
    bad := bad || 'session_start'::text;
  end if;
  if old.session_end is not null and (new.session_end is null or new.session_end > old.session_end) then
    bad := bad || 'session_end'::text;
  end if;

  if array_length(bad, 1) is not null then
    raise exception 'RULES_LOCKED until % — cannot loosen: %', old.rules_locked_until, array_to_string(bad, ', ')
      using errcode = 'check_violation';
  end if;

  return new;
end $$;

drop trigger if exists accounts_rule_lock on public.accounts;
create trigger accounts_rule_lock
  before update on public.accounts
  for each row execute function public.accounts_enforce_rule_lock();
