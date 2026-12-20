-- SnapCut AI initial database schema
-- Enforces Row Level Security, atomic quota reservations, and zero image binary/URL storage.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  razorpay_customer_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  status text not null check (status in ('uploading', 'validating', 'processing', 'completed', 'failed', 'expired')),
  credit_source text not null check (credit_source in ('free', 'subscription', 'pack')),
  safe_error_code text,
  original_filename text,
  input_format text check (input_format is null or input_format in ('png', 'jpeg', 'webp')),
  input_bytes bigint check (input_bytes is null or (input_bytes > 0 and input_bytes <= 20971520)),
  input_width integer check (input_width is null or input_width > 0),
  input_height integer check (input_height is null or input_height > 0),
  output_format text check (output_format is null or output_format in ('png', 'webp')),
  output_width integer check (output_width is null or output_width > 0),
  output_height integer check (output_height is null or output_height > 0),
  output_has_alpha boolean,
  -- Cloudinary private asset identifiers only. Never store permanent URLs or image bytes.
  source_public_id text,
  result_public_id text,
  source_deleted_at timestamptz,
  result_deleted_at timestamptz,
  provider_request_id text,
  result_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint jobs_owner_idempotency_unique unique (owner_id, idempotency_key)
);

create table if not exists public.usage_ledger (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  razorpay_event_id text,
  credit_type text not null check (credit_type in ('free', 'subscription', 'pack')),
  quantity integer not null check (quantity <> 0),
  reservation_state text not null check (reservation_state in ('reserved', 'consumed', 'released', 'granted', 'expired')),
  cycle_ref text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  razorpay_subscription_id text unique,
  razorpay_plan_id text,
  status text not null check (status in ('created', 'authenticated', 'active', 'pending', 'halted', 'cancelled', 'completed', 'expired', 'paused')),
  active_cycle_ref text,
  current_start timestamptz,
  current_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.razorpay_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  event_type text not null,
  status text not null check (status in ('processing', 'processed', 'ignored', 'failed')),
  safe_error_code text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

-- ---------------------------------------------------------------------------
-- 2. Indexes & Idempotency Constraints
-- ---------------------------------------------------------------------------

create index if not exists idx_jobs_owner_created
  on public.jobs (owner_id, created_at desc);

create index if not exists idx_jobs_cleanup_expired
  on public.jobs (result_expires_at)
  where result_public_id is not null and result_deleted_at is null;

create index if not exists idx_jobs_cleanup_sources
  on public.jobs (created_at)
  where source_public_id is not null and source_deleted_at is null;

create index if not exists idx_usage_ledger_owner_type_state
  on public.usage_ledger (owner_id, credit_type, reservation_state, created_at desc);

create unique index if not exists idx_usage_ledger_one_per_job
  on public.usage_ledger (job_id)
  where job_id is not null and reservation_state in ('reserved', 'consumed', 'released');

create unique index if not exists idx_usage_ledger_grant_event
  on public.usage_ledger (razorpay_event_id, credit_type)
  where razorpay_event_id is not null and reservation_state = 'granted';

create unique index if not exists idx_usage_ledger_sub_cycle_grant
  on public.usage_ledger (owner_id, cycle_ref)
  where credit_type = 'subscription' and reservation_state in ('granted', 'expired') and cycle_ref is not null;

-- ---------------------------------------------------------------------------
-- 3. Timestamps & Profile Auto-creation Trigger
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_jobs_updated_at on public.jobs;
create trigger trg_jobs_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

drop trigger if exists trg_usage_ledger_updated_at on public.usage_ledger;
create trigger trg_usage_ledger_updated_at
  before update on public.usage_ledger
  for each row execute function public.set_updated_at();

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 4. Row Level Security (RLS)
--    Users may ONLY read their own profile, jobs, usage records, and subscription.
--    All mutations occur exclusively through trusted server-side Edge Functions.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.usage_ledger enable row level security;
alter table public.subscriptions enable row level security;
alter table public.razorpay_events enable row level security;

-- Drop existing policies safely for idempotency
drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "jobs_select_own" on public.jobs;
drop policy if exists "usage_ledger_select_own" on public.usage_ledger;
drop policy if exists "subscriptions_select_own" on public.subscriptions;

create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

create policy "jobs_select_own"
  on public.jobs for select
  to authenticated
  using (auth.uid() = owner_id);

create policy "usage_ledger_select_own"
  on public.usage_ledger for select
  to authenticated
  using (auth.uid() = owner_id);

create policy "subscriptions_select_own"
  on public.subscriptions for select
  to authenticated
  using (auth.uid() = owner_id);

-- Intentionally NO select/insert/update/delete policies on razorpay_events.
-- Intentionally NO insert/update/delete policies for authenticated/anon on any table.

-- Tighten base privileges so anon/authenticated cannot attempt direct writes.
revoke insert, update, delete, truncate on public.profiles, public.jobs, public.usage_ledger, public.subscriptions, public.razorpay_events from anon, authenticated;
revoke select on public.razorpay_events from anon, authenticated;
-- Hide internal Cloudinary public IDs from direct client selects by granting only safe columns if desired.
-- Note: RLS applies per row; column-level select privileges restrict sensitive columns.
revoke select on public.jobs from anon, authenticated;
grant select (
  id,
  owner_id,
  status,
  credit_source,
  safe_error_code,
  original_filename,
  input_format,
  input_bytes,
  input_width,
  input_height,
  output_format,
  output_width,
  output_height,
  output_has_alpha,
  result_expires_at,
  result_deleted_at,
  created_at,
  updated_at
) on public.jobs to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Atomic Quota, Reservation, Finalization, and Billing RPCs
-- ---------------------------------------------------------------------------

create or replace function public.get_quota_status(p_owner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_free_daily_limit constant integer := 2;
  v_free_monthly_limit constant integer := 10;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  v_month_start timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
  v_free_daily_used integer := 0;
  v_free_monthly_used integer := 0;
  v_free_remaining integer := 0;
  v_sub record;
  v_sub_remaining integer := 0;
  v_pack_remaining integer := 0;
begin
  select count(*)::integer into v_free_daily_used
  from public.usage_ledger
  where owner_id = p_owner_id
    and credit_type = 'free'
    and reservation_state in ('reserved', 'consumed')
    and created_at >= v_day_start;

  select count(*)::integer into v_free_monthly_used
  from public.usage_ledger
  where owner_id = p_owner_id
    and credit_type = 'free'
    and reservation_state in ('reserved', 'consumed')
    and created_at >= v_month_start;

  v_free_remaining := greatest(
    0,
    least(v_free_daily_limit - v_free_daily_used, v_free_monthly_limit - v_free_monthly_used)
  );

  select * into v_sub
  from public.subscriptions
  where owner_id = p_owner_id;

  if found and v_sub.active_cycle_ref is not null and v_sub.status in ('active', 'authenticated', 'pending', 'cancelled') then
    if v_sub.current_end is null or v_sub.current_end > now() then
      select greatest(0, coalesce(sum(quantity), 0))::integer into v_sub_remaining
      from public.usage_ledger
      where owner_id = p_owner_id
        and credit_type = 'subscription'
        and cycle_ref = v_sub.active_cycle_ref
        and reservation_state in ('granted', 'reserved', 'consumed');
    end if;
  end if;

  select greatest(0, coalesce(sum(quantity), 0))::integer into v_pack_remaining
  from public.usage_ledger
  where owner_id = p_owner_id
    and credit_type = 'pack'
    and reservation_state in ('granted', 'reserved', 'consumed');

  return jsonb_build_object(
    'free_daily_limit', v_free_daily_limit,
    'free_daily_used', v_free_daily_used,
    'free_monthly_limit', v_free_monthly_limit,
    'free_monthly_used', v_free_monthly_used,
    'free_remaining', v_free_remaining,
    'subscription_remaining', v_sub_remaining,
    'pack_remaining', v_pack_remaining,
    'total_available', v_free_remaining + v_sub_remaining + v_pack_remaining,
    'subscription_status', case when found then v_sub.status else null end,
    'subscription_current_end', case when found then v_sub.current_end else null end,
    'subscription_cancel_at_period_end', case when found then v_sub.cancel_at_period_end else false end
  );
end;
$$;

-- Safe RPC callable by authenticated user to read ONLY their own quota summary.
create or replace function public.get_my_quota_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'UNAUTHORIZED';
  end if;
  return public.get_quota_status(auth.uid());
end;
$$;

revoke all on function public.get_quota_status(uuid) from public, anon, authenticated;
revoke all on function public.get_my_quota_status() from public, anon;
grant execute on function public.get_my_quota_status() to authenticated;
grant execute on function public.get_quota_status(uuid) to service_role;

-- Atomic credit reservation + job creation under per-user advisory lock.
-- Priority: free allowance (2/UTC day, 10/UTC month) -> monthly subscription (non-rollover) -> credit pack (persistent).
create or replace function public.reserve_job_credit(
  p_owner_id uuid,
  p_idempotency_key text,
  p_original_filename text,
  p_input_format text,
  p_input_bytes bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing record;
  v_quota jsonb;
  v_free_remaining integer;
  v_sub_remaining integer;
  v_pack_remaining integer;
  v_credit_source text;
  v_cycle_ref text := null;
  v_job record;
begin
  -- Serialize concurrent requests for this user for the duration of the transaction.
  perform pg_advisory_xact_lock(hashtext(p_owner_id::text));

  -- Idempotency check
  select * into v_existing
  from public.jobs
  where owner_id = p_owner_id
    and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'job_id', v_existing.id,
      'status', v_existing.status,
      'credit_source', v_existing.credit_source,
      'quota', public.get_quota_status(p_owner_id)
    );
  end if;

  -- Ensure profile row exists
  insert into public.profiles (id) values (p_owner_id) on conflict (id) do nothing;

  v_quota := public.get_quota_status(p_owner_id);
  v_free_remaining := (v_quota->>'free_remaining')::integer;
  v_sub_remaining := (v_quota->>'subscription_remaining')::integer;
  v_pack_remaining := (v_quota->>'pack_remaining')::integer;

  if v_free_remaining > 0 then
    v_credit_source := 'free';
  elsif v_sub_remaining > 0 then
    v_credit_source := 'subscription';
    select active_cycle_ref into v_cycle_ref
    from public.subscriptions
    where owner_id = p_owner_id;
  elsif v_pack_remaining > 0 then
    v_credit_source := 'pack';
  else
    return jsonb_build_object(
      'ok', false,
      'error_code', 'QUOTA_EXHAUSTED',
      'quota', v_quota
    );
  end if;

  insert into public.jobs (
    owner_id,
    idempotency_key,
    status,
    credit_source,
    original_filename,
    input_format,
    input_bytes
  ) values (
    p_owner_id,
    p_idempotency_key,
    'uploading',
    v_credit_source,
    left(p_original_filename, 120),
    p_input_format,
    p_input_bytes
  )
  returning * into v_job;

  insert into public.usage_ledger (
    owner_id,
    job_id,
    credit_type,
    quantity,
    reservation_state,
    cycle_ref,
    note
  ) values (
    p_owner_id,
    v_job.id,
    v_credit_source,
    -1,
    'reserved',
    v_cycle_ref,
    'Reserved for background removal job'
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'job_id', v_job.id,
    'status', v_job.status,
    'credit_source', v_credit_source,
    'quota', public.get_quota_status(p_owner_id)
  );
end;
$$;

-- Idempotent completion: consume reserved credit and save safe metadata only.
create or replace function public.finalize_job_success(
  p_job_id uuid,
  p_result_public_id text,
  p_output_width integer,
  p_output_height integer,
  p_output_format text,
  p_output_has_alpha boolean,
  p_provider_request_id text,
  p_result_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job record;
  v_expires timestamptz;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'JOB_NOT_FOUND');
  end if;

  if v_job.status = 'completed' then
    return jsonb_build_object('ok', true, 'idempotent', true, 'job_id', v_job.id, 'source_public_id', v_job.source_public_id);
  end if;

  if v_job.status in ('failed', 'expired') then
    return jsonb_build_object('ok', false, 'error_code', 'INVALID_STATE_TRANSITION');
  end if;

  -- Enforce 24-hour maximum result retention
  v_expires := least(p_result_expires_at, now() + interval '24 hours');

  update public.jobs
  set status = 'completed',
      result_public_id = p_result_public_id,
      output_width = p_output_width,
      output_height = p_output_height,
      output_format = coalesce(p_output_format, 'png'),
      output_has_alpha = coalesce(p_output_has_alpha, true),
      provider_request_id = coalesce(p_provider_request_id, provider_request_id),
      result_expires_at = v_expires,
      safe_error_code = null
  where id = p_job_id;

  update public.usage_ledger
  set reservation_state = 'consumed',
      note = 'Consumed after completed background removal'
  where job_id = p_job_id
    and reservation_state = 'reserved';

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'job_id', v_job.id,
    'source_public_id', v_job.source_public_id
  );
end;
$$;

-- Idempotent failure: release reserved credit immediately.
create or replace function public.finalize_job_failure(
  p_job_id uuid,
  p_safe_error_code text,
  p_provider_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job record;
  v_sub record;
  v_ledger record;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'JOB_NOT_FOUND');
  end if;

  if v_job.status in ('failed', 'expired') then
    return jsonb_build_object('ok', true, 'idempotent', true, 'job_id', v_job.id, 'source_public_id', v_job.source_public_id);
  end if;

  if v_job.status = 'completed' then
    return jsonb_build_object('ok', false, 'error_code', 'ALREADY_COMPLETED');
  end if;

  update public.jobs
  set status = 'failed',
      safe_error_code = p_safe_error_code,
      provider_request_id = coalesce(p_provider_request_id, provider_request_id)
  where id = p_job_id;

  select * into v_ledger
  from public.usage_ledger
  where job_id = p_job_id
    and reservation_state = 'reserved'
  for update;

  if found then
    -- If it was a subscription reservation from a previous billing cycle, expire instead of restoring
    if v_ledger.credit_type = 'subscription' then
      select * into v_sub from public.subscriptions where owner_id = v_job.owner_id;
      if found and v_sub.active_cycle_ref = v_ledger.cycle_ref then
        update public.usage_ledger
        set reservation_state = 'released',
            note = 'Released after job failure'
        where id = v_ledger.id;
      else
        update public.usage_ledger
        set reservation_state = 'expired',
            note = 'Expired after job failure in previous billing cycle'
        where id = v_ledger.id;
      end if;
    else
      update public.usage_ledger
      set reservation_state = 'released',
          note = 'Released after job failure'
      where id = v_ledger.id;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'job_id', v_job.id,
    'source_public_id', v_job.source_public_id
  );
end;
$$;

-- Grant one-time credit pack (idempotent per Razorpay event ID)
create or replace function public.grant_credit_pack(
  p_owner_id uuid,
  p_event_id text,
  p_quantity integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_quantity <= 0 then
    raise exception 'INVALID_QUANTITY';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_owner_id::text));

  insert into public.usage_ledger (
    owner_id,
    razorpay_event_id,
    credit_type,
    quantity,
    reservation_state,
    note
  ) values (
    p_owner_id,
    p_event_id,
    'pack',
    p_quantity,
    'granted',
    'One-time credit pack purchase'
  )
  on conflict (razorpay_event_id, credit_type) where razorpay_event_id is not null and reservation_state = 'granted'
  do nothing;

  return jsonb_build_object('ok', true, 'quota', public.get_quota_status(p_owner_id));
end;
$$;

-- Refresh monthly subscription cycle without rolling over unused credits.
create or replace function public.refresh_subscription_cycle(
  p_owner_id uuid,
  p_event_id text,
  p_subscription_id text,
  p_plan_id text,
  p_status text,
  p_cycle_ref text,
  p_current_start timestamptz,
  p_current_end timestamptz,
  p_credits integer default 100
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_owner_id::text));

  insert into public.subscriptions (
    owner_id,
    razorpay_subscription_id,
    razorpay_plan_id,
    status,
    active_cycle_ref,
    current_start,
    current_end,
    cancel_at_period_end
  ) values (
    p_owner_id,
    p_subscription_id,
    p_plan_id,
    p_status,
    p_cycle_ref,
    p_current_start,
    p_current_end,
    false
  )
  on conflict (owner_id) do update set
    razorpay_subscription_id = excluded.razorpay_subscription_id,
    razorpay_plan_id = excluded.razorpay_plan_id,
    status = excluded.status,
    active_cycle_ref = excluded.active_cycle_ref,
    current_start = excluded.current_start,
    current_end = excluded.current_end,
    cancel_at_period_end = false;

  -- Expire previous cycle granted subscription credits (no rollover)
  update public.usage_ledger
  set reservation_state = 'expired',
      note = 'Expired unused credits from previous billing cycle'
  where owner_id = p_owner_id
    and credit_type = 'subscription'
    and reservation_state = 'granted'
    and cycle_ref is distinct from p_cycle_ref;

  -- Grant fresh credits for this cycle (idempotent per cycle_ref)
  insert into public.usage_ledger (
    owner_id,
    razorpay_event_id,
    credit_type,
    quantity,
    reservation_state,
    cycle_ref,
    note
  ) values (
    p_owner_id,
    p_event_id,
    'subscription',
    p_credits,
    'granted',
    p_cycle_ref,
    'Monthly subscription cycle credits'
  )
  on conflict (owner_id, cycle_ref) where credit_type = 'subscription' and reservation_state in ('granted', 'expired') and cycle_ref is not null
  do nothing;

  return jsonb_build_object('ok', true, 'quota', public.get_quota_status(p_owner_id));
end;
$$;

revoke all on function public.reserve_job_credit(uuid, text, text, text, bigint) from public, anon, authenticated;
revoke all on function public.finalize_job_success(uuid, text, integer, integer, text, boolean, text, timestamptz) from public, anon, authenticated;
revoke all on function public.finalize_job_failure(uuid, text, text) from public, anon, authenticated;
revoke all on function public.grant_credit_pack(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.refresh_subscription_cycle(uuid, text, text, text, text, text, timestamptz, timestamptz, integer) from public, anon, authenticated;

grant execute on function public.reserve_job_credit(uuid, text, text, text, bigint) to service_role;
grant execute on function public.finalize_job_success(uuid, text, integer, integer, text, boolean, text, timestamptz) to service_role;
grant execute on function public.finalize_job_failure(uuid, text, text) to service_role;
grant execute on function public.grant_credit_pack(uuid, text, integer) to service_role;
grant execute on function public.refresh_subscription_cycle(uuid, text, text, text, text, text, timestamptz, timestamptz, integer) to service_role;
