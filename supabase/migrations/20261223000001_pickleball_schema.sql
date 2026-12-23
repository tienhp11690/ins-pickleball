-- =============================================================================
-- CLB Pickleball (Techcombank • Giải pháp Bảo hiểm)
-- Complete Supabase Postgres Schema, Indexes, RLS Policies, RPCs & Storage
-- Run once in Supabase Dashboard -> SQL Editor
-- =============================================================================

-- 1. Private schema for internal RLS helpers (NOT exposed via Data API)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- 2. Core Tables (bigint identity PKs, timestamptz, text, strict constraints)

create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.member_labels (
  id bigint generated always as identity primary key,
  name text not null unique,
  color text not null default '#10b981',
  description text not null default '',
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  id bigint generated always as identity primary key,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  nickname text not null default '',
  email text not null default '',
  phone text not null default '',
  department text not null default 'Bộ phận Giải pháp Bảo hiểm',
  avatar_id text not null default 'duck-paddle',
  gender text not null default 'male' check (gender in ('male', 'female', 'other')),
  birth_year integer check (birth_year is null or (birth_year between 1940 and 2020)),
  can_self_edit boolean not null default false,
  role text not null default 'member' check (role in ('admin', 'member')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists members_auth_user_id_idx on public.members (auth_user_id);
create index if not exists members_active_role_idx on public.members (is_active, role);
create index if not exists members_email_lower_idx on public.members (lower(trim(email)));

create table if not exists public.member_label_assignments (
  member_id bigint not null references public.members(id) on delete cascade,
  label_id bigint not null references public.member_labels(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (member_id, label_id)
);

create index if not exists member_label_assignments_label_id_idx on public.member_label_assignments (label_id);

create table if not exists public.venues (
  id bigint generated always as identity primary key,
  name text not null,
  address text not null default '',
  directions text not null default '',
  map_url text not null default '',
  note text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recurring_schedules (
  id bigint generated always as identity primary key,
  title text not null,
  day_of_week integer not null check (day_of_week between 1 and 7),
  start_time text not null,
  end_time text not null,
  venue_id bigint not null references public.venues(id) on delete restrict,
  max_players integer not null default 12 check (max_players >= 2),
  note text not null default '',
  effective_from date not null,
  weeks_ahead integer not null default 4 check (weeks_ahead between 1 and 24),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recurring_schedules_venue_id_idx on public.recurring_schedules (venue_id);

create table if not exists public.events (
  id bigint generated always as identity primary key,
  recurring_schedule_id bigint references public.recurring_schedules(id) on delete set null,
  title text not null,
  event_date date not null,
  start_time text not null,
  end_time text not null,
  venue_id bigint not null references public.venues(id) on delete restrict,
  max_players integer not null default 12 check (max_players >= 2),
  status text not null default 'open' check (status in ('open', 'closed', 'cancelled')),
  admin_note text not null default '',
  is_custom_override boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists events_schedule_date_uidx
  on public.events (recurring_schedule_id, event_date)
  where recurring_schedule_id is not null;
create index if not exists events_venue_id_idx on public.events (venue_id);
create index if not exists events_date_status_idx on public.events (event_date, status);

create table if not exists public.invite_links (
  id bigint generated always as identity primary key,
  token text not null unique,
  event_id bigint references public.events(id) on delete set null,
  title text not null default '',
  created_by_member_id bigint references public.members(id) on delete set null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  uses_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists invite_links_event_id_idx on public.invite_links (event_id);
create index if not exists invite_links_created_by_idx on public.invite_links (created_by_member_id);

create table if not exists public.event_registrations (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events(id) on delete cascade,
  member_id bigint references public.members(id) on delete cascade,
  guest_name text not null default '',
  guest_name_normalized text not null default '',
  guest_gender text not null default 'male' check (guest_gender in ('male', 'female', 'other')),
  guest_avatar_id text not null default 'pickle-smile',
  is_guest boolean not null default false,
  note text not null default '',
  registered_by_member_id bigint references public.members(id) on delete set null,
  invite_link_id bigint references public.invite_links(id) on delete set null,
  status text not null default 'registered' check (status in ('registered', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists event_registrations_member_active_uidx
  on public.event_registrations (event_id, member_id)
  where status = 'registered' and member_id is not null;
create unique index if not exists event_registrations_guest_active_uidx
  on public.event_registrations (event_id, guest_name_normalized)
  where status = 'registered' and is_guest = true;
create index if not exists event_registrations_member_id_idx on public.event_registrations (member_id);
create index if not exists event_registrations_registered_by_idx on public.event_registrations (registered_by_member_id);
create index if not exists event_registrations_invite_link_idx on public.event_registrations (invite_link_id);

create table if not exists public.guest_registration_logs (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events(id) on delete cascade,
  registration_id bigint references public.event_registrations(id) on delete set null,
  guest_name text not null,
  guest_name_normalized text not null,
  guest_gender text not null default 'male' check (guest_gender in ('male', 'female', 'other')),
  guest_avatar_id text not null default 'pickle-smile',
  invite_link_id bigint references public.invite_links(id) on delete set null,
  note text not null default '',
  promoted_member_id bigint references public.members(id) on delete set null,
  promoted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists guest_logs_event_id_idx on public.guest_registration_logs (event_id);
create index if not exists guest_logs_reg_id_idx on public.guest_registration_logs (registration_id);
create index if not exists guest_logs_invite_id_idx on public.guest_registration_logs (invite_link_id);
create index if not exists guest_logs_promoted_member_idx on public.guest_registration_logs (promoted_member_id);

create table if not exists public.transactions (
  id bigint generated always as identity primary key,
  type text not null check (type in ('fund_income', 'fund_expense', 'personal_expense')),
  amount bigint not null check (amount > 0),
  description text not null,
  transaction_date date not null,
  member_id bigint references public.members(id) on delete set null,
  created_by_member_id bigint references public.members(id) on delete set null,
  status text not null check (status in ('confirmed', 'pending', 'rejected', 'self_reported')),
  note text not null default '',
  receipt_path text,
  reviewed_by_member_id bigint references public.members(id) on delete set null,
  reviewed_at timestamptz,
  review_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists transactions_date_status_idx on public.transactions (transaction_date, status);
create index if not exists transactions_member_id_idx on public.transactions (member_id);
create index if not exists transactions_created_by_idx on public.transactions (created_by_member_id);
create index if not exists transactions_reviewed_by_idx on public.transactions (reviewed_by_member_id);

create table if not exists public.transaction_history (
  id bigint generated always as identity primary key,
  transaction_id bigint not null references public.transactions(id) on delete cascade,
  action text not null,
  actor_member_id bigint references public.members(id) on delete set null,
  actor_name text not null default '',
  old_status text not null default '',
  new_status text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists transaction_history_tx_id_idx on public.transaction_history (transaction_id);
create index if not exists transaction_history_actor_idx on public.transaction_history (actor_member_id);

create table if not exists public.fund_collections (
  id bigint generated always as identity primary key,
  title text not null,
  amount_per_member bigint not null check (amount_per_member > 0),
  due_date text not null default '',
  note text not null default '',
  status text not null default 'open' check (status in ('open', 'closed')),
  created_by_member_id bigint references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fund_collections_created_by_idx on public.fund_collections (created_by_member_id);

create table if not exists public.fund_collection_items (
  id bigint generated always as identity primary key,
  collection_id bigint not null references public.fund_collections(id) on delete cascade,
  member_id bigint not null references public.members(id) on delete cascade,
  amount bigint not null check (amount > 0),
  status text not null default 'unpaid' check (status in ('unpaid', 'paid')),
  paid_at timestamptz,
  confirmed_by_member_id bigint references public.members(id) on delete set null,
  transaction_id bigint references public.transactions(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (collection_id, member_id)
);

create index if not exists fund_collection_items_member_status_idx on public.fund_collection_items (member_id, status);
create index if not exists fund_collection_items_confirmed_by_idx on public.fund_collection_items (confirmed_by_member_id);
create index if not exists fund_collection_items_tx_idx on public.fund_collection_items (transaction_id);

create table if not exists public.profile_edit_requests (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.members(id) on delete cascade,
  proposed_full_name text not null,
  proposed_nickname text not null default '',
  proposed_gender text not null default 'male' check (proposed_gender in ('male', 'female', 'other')),
  proposed_birth_year integer,
  proposed_department text not null default '',
  proposed_phone text not null default '',
  proposed_email text not null default '',
  proposed_avatar_id text not null default 'duck-paddle',
  reason text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by_member_id bigint references public.members(id) on delete set null,
  reviewed_at timestamptz,
  review_note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists profile_edit_requests_member_idx on public.profile_edit_requests (member_id);
create index if not exists profile_edit_requests_status_idx on public.profile_edit_requests (status, created_at desc);
create index if not exists profile_edit_requests_reviewed_by_idx on public.profile_edit_requests (reviewed_by_member_id);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_member_id bigint references public.members(id) on delete set null,
  actor_name text not null default '',
  action text not null,
  target_type text not null default '',
  target_id text not null default '',
  details_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_actor_idx on public.audit_logs (actor_member_id);

-- =============================================================================
-- 3. Private Helper Functions for RLS (never callable directly by anon/authenticated)
-- =============================================================================

create or replace function private.current_member_id()
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select id
  from public.members
  where auth_user_id = (select auth.uid())
    and is_active = true
  limit 1;
$$;

create or replace function private.is_active_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.members
    where auth_user_id = (select auth.uid())
      and is_active = true
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.members
    where auth_user_id = (select auth.uid())
      and role = 'admin'
      and is_active = true
  );
$$;

create or replace function private.allow_global_self_edit()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select value = 'true' from public.app_settings where key = 'allow_member_self_edit' limit 1),
    false
  );
$$;

revoke execute on all functions in schema private from public, anon, authenticated;

-- =============================================================================
-- 4. Enable RLS & Explicit Least-Privilege Grants
-- =============================================================================

alter table public.app_settings enable row level security;
alter table public.member_labels enable row level security;
alter table public.members enable row level security;
alter table public.member_label_assignments enable row level security;
alter table public.venues enable row level security;
alter table public.recurring_schedules enable row level security;
alter table public.events enable row level security;
alter table public.invite_links enable row level security;
alter table public.event_registrations enable row level security;
alter table public.guest_registration_logs enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_history enable row level security;
alter table public.fund_collections enable row level security;
alter table public.fund_collection_items enable row level security;
alter table public.profile_edit_requests enable row level security;
alter table public.audit_logs enable row level security;

-- Revoke direct table access from anon (anon ONLY accesses public invite & branding RPCs)
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Grant authenticated baseline table/sequence privileges (strictly gated by RLS policies below)
grant usage on schema public to authenticated, anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- =============================================================================
-- 5. RLS Policies (Always TO authenticated, wrapped (select ...), USING + WITH CHECK)
-- =============================================================================

-- app_settings
drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists app_settings_admin_write on public.app_settings;
create policy app_settings_admin_write on public.app_settings
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- member_labels
drop policy if exists member_labels_select on public.member_labels;
create policy member_labels_select on public.member_labels
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists member_labels_admin_write on public.member_labels;
create policy member_labels_admin_write on public.member_labels
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- members
drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists members_admin_insert on public.members;
create policy members_admin_insert on public.members
  for insert to authenticated
  with check ((select private.is_admin()));

drop policy if exists members_admin_delete on public.members;
create policy members_admin_delete on public.members
  for delete to authenticated
  using ((select private.is_admin()));

drop policy if exists members_admin_update on public.members;
create policy members_admin_update on public.members
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists members_self_update on public.members;
create policy members_self_update on public.members
  for update to authenticated
  using (
    auth_user_id = (select auth.uid())
    and is_active = true
    and (can_self_edit = true or (select private.allow_global_self_edit()))
  )
  with check (
    auth_user_id = (select auth.uid())
    and is_active = true
    and role = 'member'
  );

-- member_label_assignments
drop policy if exists member_label_assignments_select on public.member_label_assignments;
create policy member_label_assignments_select on public.member_label_assignments
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists member_label_assignments_admin_write on public.member_label_assignments;
create policy member_label_assignments_admin_write on public.member_label_assignments
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- venues
drop policy if exists venues_select on public.venues;
create policy venues_select on public.venues
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists venues_admin_write on public.venues;
create policy venues_admin_write on public.venues
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- recurring_schedules
drop policy if exists recurring_schedules_select on public.recurring_schedules;
create policy recurring_schedules_select on public.recurring_schedules
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists recurring_schedules_admin_write on public.recurring_schedules;
create policy recurring_schedules_admin_write on public.recurring_schedules
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- events
drop policy if exists events_select on public.events;
create policy events_select on public.events
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists events_admin_write on public.events;
create policy events_admin_write on public.events
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- invite_links (Admin only direct access; guests use public.get_public_invite / register_via_invite RPCs)
drop policy if exists invite_links_admin_all on public.invite_links;
create policy invite_links_admin_all on public.invite_links
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- event_registrations
drop policy if exists event_registrations_select on public.event_registrations;
create policy event_registrations_select on public.event_registrations
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists event_registrations_insert on public.event_registrations;
create policy event_registrations_insert on public.event_registrations
  for insert to authenticated
  with check (
    (select private.is_admin())
    or (
      (select private.is_active_member())
      and (
        (is_guest = false and member_id = (select private.current_member_id()))
        or (is_guest = true and member_id is null and registered_by_member_id = (select private.current_member_id()))
      )
    )
  );

drop policy if exists event_registrations_update on public.event_registrations;
create policy event_registrations_update on public.event_registrations
  for update to authenticated
  using (
    (select private.is_admin())
    or (is_guest = false and member_id = (select private.current_member_id()))
    or (is_guest = true and registered_by_member_id = (select private.current_member_id()))
  )
  with check (
    (select private.is_admin())
    or (is_guest = false and member_id = (select private.current_member_id()))
    or (is_guest = true and registered_by_member_id = (select private.current_member_id()))
  );

drop policy if exists event_registrations_admin_delete on public.event_registrations;
create policy event_registrations_admin_delete on public.event_registrations
  for delete to authenticated
  using ((select private.is_admin()));

-- guest_registration_logs
drop policy if exists guest_logs_admin_select on public.guest_registration_logs;
create policy guest_logs_admin_select on public.guest_registration_logs
  for select to authenticated
  using ((select private.is_admin()));

drop policy if exists guest_logs_member_insert on public.guest_registration_logs;
create policy guest_logs_member_insert on public.guest_registration_logs
  for insert to authenticated
  with check ((select private.is_active_member()));

drop policy if exists guest_logs_admin_update on public.guest_registration_logs;
create policy guest_logs_admin_update on public.guest_registration_logs
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists guest_logs_admin_delete on public.guest_registration_logs;
create policy guest_logs_admin_delete on public.guest_registration_logs
  for delete to authenticated
  using ((select private.is_admin()));

-- transactions
drop policy if exists transactions_select on public.transactions;
create policy transactions_select on public.transactions
  for select to authenticated
  using (
    (select private.is_admin())
    or (
      (select private.is_active_member())
      and (
        type in ('fund_income', 'fund_expense')
        or member_id = (select private.current_member_id())
        or created_by_member_id = (select private.current_member_id())
      )
    )
  );

drop policy if exists transactions_insert on public.transactions;
create policy transactions_insert on public.transactions
  for insert to authenticated
  with check (
    (select private.is_admin())
    or (
      (select private.is_active_member())
      and member_id = (select private.current_member_id())
      and created_by_member_id = (select private.current_member_id())
      and (
        (type = 'fund_income' and status = 'pending')
        or (type = 'personal_expense' and status = 'self_reported')
      )
    )
  );

drop policy if exists transactions_admin_update on public.transactions;
create policy transactions_admin_update on public.transactions
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists transactions_admin_delete on public.transactions;
create policy transactions_admin_delete on public.transactions
  for delete to authenticated
  using ((select private.is_admin()));

-- transaction_history
drop policy if exists transaction_history_select on public.transaction_history;
create policy transaction_history_select on public.transaction_history
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists transaction_history_insert on public.transaction_history;
create policy transaction_history_insert on public.transaction_history
  for insert to authenticated
  with check (
    (select private.is_admin())
    or (actor_member_id = (select private.current_member_id()))
  );

-- fund_collections
drop policy if exists fund_collections_select on public.fund_collections;
create policy fund_collections_select on public.fund_collections
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists fund_collections_admin_write on public.fund_collections;
create policy fund_collections_admin_write on public.fund_collections
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- fund_collection_items
drop policy if exists fund_collection_items_select on public.fund_collection_items;
create policy fund_collection_items_select on public.fund_collection_items
  for select to authenticated
  using ((select private.is_active_member()));

drop policy if exists fund_collection_items_admin_write on public.fund_collection_items;
create policy fund_collection_items_admin_write on public.fund_collection_items
  for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- profile_edit_requests
drop policy if exists profile_edit_requests_select on public.profile_edit_requests;
create policy profile_edit_requests_select on public.profile_edit_requests
  for select to authenticated
  using (
    (select private.is_admin())
    or member_id = (select private.current_member_id())
  );

drop policy if exists profile_edit_requests_insert on public.profile_edit_requests;
create policy profile_edit_requests_insert on public.profile_edit_requests
  for insert to authenticated
  with check (
    member_id = (select private.current_member_id())
    and status = 'pending'
  );

drop policy if exists profile_edit_requests_admin_update on public.profile_edit_requests;
create policy profile_edit_requests_admin_update on public.profile_edit_requests
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- audit_logs (admin reads; authenticated writes own actions; immutable)
drop policy if exists audit_logs_admin_select on public.audit_logs;
create policy audit_logs_admin_select on public.audit_logs
  for select to authenticated
  using ((select private.is_admin()));

drop policy if exists audit_logs_insert on public.audit_logs;
create policy audit_logs_insert on public.audit_logs
  for insert to authenticated
  with check (
    (select private.is_admin())
    or actor_member_id = (select private.current_member_id())
  );

-- =============================================================================
-- 6. RPC Functions (Strictly Validated, Search-Path Hardened)
-- =============================================================================

-- 6a. Public branding for Login page (no private bank/member info)
create or replace function public.get_public_branding()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'group_name', coalesce((select value from public.app_settings where key = 'group_name'), 'CLB Pickleball Giải pháp Bảo hiểm'),
    'organization_name', coalesce((select value from public.app_settings where key = 'organization_name'), 'Bộ phận Giải pháp Bảo hiểm • Techcombank'),
    'welcome_message', coalesce((select value from public.app_settings where key = 'welcome_message'), '')
  );
$$;

revoke all on function public.get_public_branding() from public;
grant execute on function public.get_public_branding() to anon, authenticated;

-- 6b. Link or auto-provision current Supabase Auth user into public.members
create or replace function public.ensure_current_member()
returns public.members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_member public.members;
  v_admin_emails text[];
  v_should_admin boolean := false;
  v_allow_signup boolean := true;
  v_full_name text;
  v_nickname text;
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập Supabase Auth.' using errcode = '28000';
  end if;

  select lower(trim(email)) into v_email from auth.users where id = v_uid;
  if v_email is null or v_email = '' then
    raise exception 'Tài khoản chưa có địa chỉ email hợp lệ.' using errcode = '22023';
  end if;

  select array_agg(lower(trim(x)))
    into v_admin_emails
  from unnest(string_to_array(
    coalesce((select value from public.app_settings where key = 'admin_emails'), ''),
    ','
  )) as x
  where trim(x) <> '';

  v_should_admin := (v_admin_emails is not null and v_email = any(v_admin_emails));

  -- 1. Match by immutable auth_user_id
  select * into v_member from public.members where auth_user_id = v_uid limit 1;
  if found then
    if not v_member.is_active then
      raise exception 'Tài khoản thành viên này đã bị Admin tạm khóa.' using errcode = '42501';
    end if;
    if v_should_admin and v_member.role <> 'admin' then
      update public.members set role = 'admin', updated_at = now() where id = v_member.id returning * into v_member;
    end if;
    return v_member;
  end if;

  -- 2. Match existing unlinked member by email
  select * into v_member
  from public.members
  where lower(trim(email)) = v_email
  order by id asc
  limit 1;

  if found then
    if not v_member.is_active then
      raise exception 'Tài khoản thành viên này đã bị Admin tạm khóa.' using errcode = '42501';
    end if;
    if v_member.auth_user_id is not null and v_member.auth_user_id <> v_uid then
      raise exception 'Email này đã được liên kết với một tài khoản khác.' using errcode = '23505';
    end if;
    update public.members
    set auth_user_id = v_uid,
        email = v_email,
        role = case when v_should_admin then 'admin' else role end,
        updated_at = now()
    where id = v_member.id
    returning * into v_member;

    insert into public.audit_logs (actor_member_id, actor_name, action, target_type, target_id, details_json)
    values (v_member.id, v_member.full_name, 'auth.supabase_linked', 'member', v_member.id::text, jsonb_build_object('email', v_email));
    return v_member;
  end if;

  -- 3. Auto-provision if allowed
  select coalesce((select value <> 'false' from public.app_settings where key = 'allow_auto_provision'), true)
    into v_allow_signup;
  if not v_allow_signup then
    raise exception 'Email % chưa có trong danh sách thành viên CLB. Vui lòng liên hệ Admin.', v_email using errcode = '42501';
  end if;

  v_full_name := initcap(regexp_replace(split_part(v_email, '@', 1), '[._\-+]+', ' ', 'g'));
  if trim(v_full_name) = '' then
    v_full_name := v_email;
  end if;
  v_nickname := split_part(v_full_name, ' ', array_length(string_to_array(trim(v_full_name), ' '), 1));

  insert into public.members (
    auth_user_id, full_name, nickname, email, department, avatar_id, gender, role, is_active
  )
  values (
    v_uid, v_full_name, v_nickname, v_email, 'Bộ phận Giải pháp Bảo hiểm', 'duck-paddle', 'male',
    case when v_should_admin then 'admin' else 'member' end,
    true
  )
  returning * into v_member;

  insert into public.audit_logs (actor_member_id, actor_name, action, target_type, target_id, details_json)
  values (v_member.id, v_member.full_name, 'auth.supabase_provisioned', 'member', v_member.id::text, jsonb_build_object('email', v_email, 'role', v_member.role));

  return v_member;
end;
$$;

revoke all on function public.ensure_current_member() from public, anon;
grant execute on function public.ensure_current_member() to authenticated;

-- 6c. Generate upcoming events from active recurring_schedules (idempotent)
create or replace function public.generate_upcoming_events()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sched record;
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_d date;
  v_end date;
  v_dow integer;
  v_created integer := 0;
  v_rowcount integer;
begin
  if not (select private.is_active_member()) then
    return 0;
  end if;

  for v_sched in
    select * from public.recurring_schedules where is_active = true
  loop
    v_d := greatest(v_today, v_sched.effective_from);
    v_end := v_today + (v_sched.weeks_ahead * 7);
    while v_d <= v_end loop
      v_dow := extract(isodow from v_d)::integer;
      if v_dow = v_sched.day_of_week then
        insert into public.events (
          recurring_schedule_id, title, event_date, start_time, end_time,
          venue_id, max_players, status, admin_note, is_custom_override
        )
        values (
          v_sched.id, v_sched.title, v_d, v_sched.start_time, v_sched.end_time,
          v_sched.venue_id, v_sched.max_players, 'open', v_sched.note, false
        )
        on conflict (recurring_schedule_id, event_date) where recurring_schedule_id is not null
        do nothing;
        get diagnostics v_rowcount = row_count;
        v_created := v_created + v_rowcount;
      end if;
      v_d := v_d + 1;
    end loop;
  end loop;

  return v_created;
end;
$$;

revoke all on function public.generate_upcoming_events() from public, anon;
grant execute on function public.generate_upcoming_events() to authenticated;

-- 6d. Atomic Admin confirm / unconfirm fund collection item
create or replace function public.confirm_collection_item(
  p_collection_id bigint,
  p_item_id bigint,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin public.members;
  v_item record;
  v_tx_id bigint;
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if not (select private.is_admin()) then
    raise exception 'Chỉ Admin mới có quyền xác nhận đã nộp quỹ.' using errcode = '42501';
  end if;

  select * into v_admin from public.members where id = (select private.current_member_id());

  select fci.*, fc.title as collection_title, m.full_name as member_name
    into v_item
  from public.fund_collection_items fci
  join public.fund_collections fc on fc.id = fci.collection_id
  join public.members m on m.id = fci.member_id
  where fci.id = p_item_id and fci.collection_id = p_collection_id
  for update of fci;

  if not found then
    raise exception 'Không tìm thấy khoản phải thu của thành viên.' using errcode = 'P0002';
  end if;
  if v_item.status = 'paid' then
    raise exception '% đã được xác nhận nộp khoản này rồi.', v_item.member_name using errcode = '23505';
  end if;

  insert into public.transactions (
    type, amount, description, transaction_date, member_id, created_by_member_id,
    status, note, reviewed_by_member_id, reviewed_at, review_note
  )
  values (
    'fund_income', v_item.amount, v_item.collection_title, v_today, v_item.member_id, v_admin.id,
    'confirmed', coalesce(nullif(trim(p_note), ''), 'Thu theo khoản phải thu #' || p_collection_id),
    v_admin.id, now(), 'Admin xác nhận đã nộp quỹ'
  )
  returning id into v_tx_id;

  insert into public.transaction_history (transaction_id, action, actor_member_id, actor_name, old_status, new_status, note)
  values (v_tx_id, 'confirmed', v_admin.id, v_admin.full_name, 'unpaid', 'confirmed', 'Xác nhận ' || v_item.member_name || ' đã nộp "' || v_item.collection_title || '"');

  update public.fund_collection_items
  set status = 'paid',
      paid_at = now(),
      confirmed_by_member_id = v_admin.id,
      transaction_id = v_tx_id,
      note = coalesce(p_note, '')
  where id = p_item_id;

  insert into public.audit_logs (actor_member_id, actor_name, action, target_type, target_id, details_json)
  values (
    v_admin.id, v_admin.full_name, 'admin.due_confirmed', 'fund_collection_item', p_item_id::text,
    jsonb_build_object('collection_id', p_collection_id, 'member_id', v_item.member_id, 'amount', v_item.amount, 'transaction_id', v_tx_id)
  );

  return jsonb_build_object(
    'transaction_id', v_tx_id,
    'message', 'Đã xác nhận ' || v_item.member_name || ' nộp quỹ và cộng vào tổng kết thu chi!'
  );
end;
$$;

revoke all on function public.confirm_collection_item(bigint, bigint, text) from public, anon;
grant execute on function public.confirm_collection_item(bigint, bigint, text) to authenticated;

create or replace function public.unconfirm_collection_item(
  p_collection_id bigint,
  p_item_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin public.members;
  v_item record;
begin
  if not (select private.is_admin()) then
    raise exception 'Chỉ Admin mới có quyền hoàn tác.' using errcode = '42501';
  end if;

  select * into v_admin from public.members where id = (select private.current_member_id());

  select fci.*, m.full_name as member_name
    into v_item
  from public.fund_collection_items fci
  join public.members m on m.id = fci.member_id
  where fci.id = p_item_id and fci.collection_id = p_collection_id
  for update of fci;

  if not found then
    raise exception 'Không tìm thấy mục cần hoàn tác.' using errcode = 'P0002';
  end if;
  if v_item.status <> 'paid' then
    raise exception 'Mục này đang ở trạng thái chưa nộp.' using errcode = '23505';
  end if;

  update public.fund_collection_items
  set status = 'unpaid', paid_at = null, confirmed_by_member_id = null, transaction_id = null
  where id = p_item_id;

  if v_item.transaction_id is not null then
    delete from public.transactions where id = v_item.transaction_id;
  end if;

  insert into public.audit_logs (actor_member_id, actor_name, action, target_type, target_id, details_json)
  values (
    v_admin.id, v_admin.full_name, 'admin.due_unconfirmed', 'fund_collection_item', p_item_id::text,
    jsonb_build_object('collection_id', p_collection_id, 'member_name', v_item.member_name, 'removed_transaction_id', v_item.transaction_id)
  );

  return jsonb_build_object(
    'message', 'Đã hoàn tác trạng thái chưa nộp cho ' || v_item.member_name || ' và cập nhật lại số dư quỹ.'
  );
end;
$$;

revoke all on function public.unconfirm_collection_item(bigint, bigint) from public, anon;
grant execute on function public.unconfirm_collection_item(bigint, bigint) to authenticated;

-- 6e. Public Invite View RPC (token-gated, strips private email & phone!)
create or replace function public.get_public_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.invite_links;
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_cur_member_id bigint := (select private.current_member_id());
  v_events jsonb;
  v_profiles jsonb;
begin
  select * into v_invite from public.invite_links where token = p_token limit 1;
  if not found then
    raise exception 'Liên kết lời mời không tồn tại.' using errcode = 'P0002';
  end if;
  if v_invite.revoked_at is not null then
    raise exception 'Liên kết lời mời này đã bị Admin thu hồi.' using errcode = 'P0001';
  end if;
  if v_invite.expires_at < now() then
    raise exception 'Liên kết lời mời này đã hết hạn.' using errcode = 'P0001';
  end if;

  with target_events as (
    select e.*,
           v.name as venue_name, v.address as venue_address, v.directions as venue_directions,
           v.map_url as venue_map_url, v.note as venue_note
    from public.events e
    join public.venues v on v.id = e.venue_id
    where (v_invite.event_id is not null and e.id = v_invite.event_id)
       or (v_invite.event_id is null and e.event_date >= v_today and e.status = 'open')
    order by e.event_date asc, e.start_time asc
    limit 8
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', te.id,
      'title', te.title,
      'event_date', to_char(te.event_date, 'YYYY-MM-DD'),
      'start_time', te.start_time,
      'end_time', te.end_time,
      'max_players', te.max_players,
      'status', te.status,
      'admin_note', te.admin_note,
      'venue_id', te.venue_id,
      'venue_name', te.venue_name,
      'venue_address', te.venue_address,
      'venue_map_url', te.venue_map_url,
      'venue', jsonb_build_object(
        'id', te.venue_id, 'name', te.venue_name, 'address', te.venue_address,
        'directions', te.venue_directions, 'map_url', te.venue_map_url, 'note', te.venue_note
      ),
      'participants', coalesce((
        select jsonb_agg(jsonb_build_object(
          'registration_id', er.id, 'member_id', m.id, 'is_guest', false,
          'name', m.full_name, 'full_name', m.full_name,
          'nickname', coalesce(nullif(m.nickname, ''), m.full_name),
          'department', m.department, 'birth_year', m.birth_year,
          'gender', m.gender, 'avatar_id', m.avatar_id, 'role', m.role,
          'note', er.note, 'created_at', er.created_at, 'labels', '[]'::jsonb
        ) order by er.created_at asc)
        from public.event_registrations er
        join public.members m on m.id = er.member_id
        where er.event_id = te.id and er.status = 'registered' and er.is_guest = false
      ), '[]'::jsonb),
      'guests', coalesce((
        select jsonb_agg(jsonb_build_object(
          'registration_id', er.id, 'member_id', null, 'is_guest', true,
          'name', er.guest_name, 'full_name', er.guest_name, 'nickname', er.guest_name,
          'department', 'Khách mời / Định danh mới', 'birth_year', null,
          'gender', er.guest_gender, 'avatar_id', er.guest_avatar_id, 'role', 'guest',
          'note', er.note, 'created_at', er.created_at, 'labels', '[]'::jsonb
        ) order by er.created_at asc)
        from public.event_registrations er
        where er.event_id = te.id and er.status = 'registered' and er.is_guest = true
      ), '[]'::jsonb),
      'my_registration_id', (
        select er.id from public.event_registrations er
        where er.event_id = te.id and er.status = 'registered' and er.member_id = v_cur_member_id
        limit 1
      )
    )
  ), '[]'::jsonb) into v_events
  from target_events te;

  -- Sanitized profiles (NEVER includes email or phone!)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'full_name', m.full_name, 'nickname', m.nickname,
    'department', m.department, 'avatar_id', m.avatar_id, 'gender', m.gender,
    'birth_year', m.birth_year, 'role', m.role, 'requires_pin', false, 'labels', '[]'::jsonb
  ) order by m.full_name asc), '[]'::jsonb)
    into v_profiles
  from public.members m
  where m.is_active = true;

  return jsonb_build_object(
    'invite', jsonb_build_object(
      'token', v_invite.token, 'title', v_invite.title,
      'event_id', v_invite.event_id, 'expires_at', v_invite.expires_at, 'uses_count', v_invite.uses_count
    ),
    'group_name', coalesce((select value from public.app_settings where key = 'group_name'), 'CLB Pickleball Giải pháp Bảo hiểm'),
    'organization_name', coalesce((select value from public.app_settings where key = 'organization_name'), 'Bộ phận Giải pháp Bảo hiểm • Techcombank'),
    'events', v_events,
    'profiles', v_profiles
  );
end;
$$;

revoke all on function public.get_public_invite(text) from public;
grant execute on function public.get_public_invite(text) to anon, authenticated;

-- 6f. Public Invite Registration RPC (atomic capacity check, never grants admin)
create or replace function public.register_via_invite(
  p_token text,
  p_event_id bigint,
  p_is_guest boolean default true,
  p_member_id bigint default null,
  p_guest_name text default '',
  p_guest_gender text default 'male',
  p_guest_avatar_id text default 'pickle-smile',
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.invite_links;
  v_event public.events;
  v_target_event_id bigint;
  v_cur_member_id bigint := (select private.current_member_id());
  v_is_admin boolean := (select private.is_admin());
  v_count integer;
  v_member public.members;
  v_reg_id bigint;
  v_norm text;
begin
  select * into v_invite from public.invite_links where token = p_token limit 1;
  if not found or v_invite.revoked_at is not null or v_invite.expires_at < now() then
    raise exception 'Liên kết lời mời không còn hiệu lực.' using errcode = 'P0001';
  end if;

  v_target_event_id := coalesce(v_invite.event_id, p_event_id);
  if v_invite.event_id is not null and p_event_id is not null and v_invite.event_id <> p_event_id then
    raise exception 'Liên kết lời mời không áp dụng cho sự kiện này.' using errcode = '22023';
  end if;

  select * into v_event from public.events where id = v_target_event_id for update;
  if not found then
    raise exception 'Sự kiện không tồn tại.' using errcode = 'P0002';
  end if;
  if v_event.status <> 'open' then
    raise exception 'Sự kiện này hiện không mở đăng ký.' using errcode = '23505';
  end if;

  select count(*) into v_count from public.event_registrations
  where event_id = v_target_event_id and status = 'registered';
  if v_count >= v_event.max_players then
    raise exception 'Sự kiện đã đủ chỗ (%/%).', v_count, v_event.max_players using errcode = '23505';
  end if;

  if not coalesce(p_is_guest, true) and p_member_id is not null then
    select * into v_member from public.members where id = p_member_id and is_active = true limit 1;
    if not found then
      raise exception 'Không tìm thấy thành viên trong danh sách.' using errcode = 'P0002';
    end if;
    if v_member.role = 'admin' and not (v_is_admin or v_cur_member_id = v_member.id) then
      raise exception 'Tài khoản Admin cần đăng nhập qua Email Magic Link để đăng ký buổi chơi.' using errcode = '42501';
    end if;
    if exists (select 1 from public.event_registrations where event_id = v_target_event_id and member_id = v_member.id and status = 'registered') then
      raise exception '% đã đăng ký sự kiện này rồi.', v_member.full_name using errcode = '23505';
    end if;

    insert into public.event_registrations (event_id, member_id, is_guest, note, registered_by_member_id, invite_link_id, status)
    values (v_target_event_id, v_member.id, false, coalesce(p_note, ''), coalesce(v_cur_member_id, v_member.id), v_invite.id, 'registered')
    returning id into v_reg_id;

    update public.invite_links set uses_count = uses_count + 1 where id = v_invite.id;
    return jsonb_build_object(
      'registration_id', v_reg_id,
      'message', 'Đã ghi tên ' || v_member.full_name || ' vào sân! Hẹn gặp trên sân nhé 🏸'
    );
  end if;

  v_norm := lower(regexp_replace(trim(coalesce(p_guest_name, '')), '\s+', ' ', 'g'));
  if v_norm = '' then
    raise exception 'Vui lòng nhập tên hiển thị.' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_registrations where event_id = v_target_event_id and is_guest = true and guest_name_normalized = v_norm and status = 'registered') then
    raise exception 'Khách mời "%" đã có trong danh sách tham gia buổi này.', trim(p_guest_name) using errcode = '23505';
  end if;

  insert into public.event_registrations (
    event_id, member_id, guest_name, guest_name_normalized, guest_gender, guest_avatar_id,
    is_guest, note, registered_by_member_id, invite_link_id, status
  )
  values (
    v_target_event_id, null, trim(p_guest_name), v_norm,
    case when p_guest_gender in ('male', 'female', 'other') then p_guest_gender else 'male' end,
    coalesce(nullif(trim(p_guest_avatar_id), ''), 'pickle-smile'),
    true, coalesce(p_note, ''), v_cur_member_id, v_invite.id, 'registered'
  )
  returning id into v_reg_id;

  insert into public.guest_registration_logs (
    event_id, registration_id, guest_name, guest_name_normalized, guest_gender, guest_avatar_id, invite_link_id, note
  )
  values (
    v_target_event_id, v_reg_id, trim(p_guest_name), v_norm,
    case when p_guest_gender in ('male', 'female', 'other') then p_guest_gender else 'male' end,
    coalesce(nullif(trim(p_guest_avatar_id), ''), 'pickle-smile'),
    v_invite.id, coalesce(p_note, '')
  );

  update public.invite_links set uses_count = uses_count + 1 where id = v_invite.id;

  return jsonb_build_object(
    'registration_id', v_reg_id,
    'message', 'Chào mừng ' || trim(p_guest_name) || '! Bạn đã vào danh sách tham gia buổi chơi 🏸'
  );
end;
$$;

revoke all on function public.register_via_invite(text, bigint, boolean, bigint, text, text, text, text) from public;
grant execute on function public.register_via_invite(text, bigint, boolean, bigint, text, text, text, text) to anon, authenticated;

-- =============================================================================
-- 7. Supabase Storage Bucket & Policies (`club-media`, private)
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'club-media',
  'club-media',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
)
on conflict (id) do nothing;

-- QR & Cover: active members can read; Admin can upload/replace/delete (upsert requires SELECT+INSERT+UPDATE)
drop policy if exists club_media_select_shared on storage.objects;
create policy club_media_select_shared on storage.objects
  for select to authenticated
  using (
    bucket_id = 'club-media'
    and (storage.foldername(name))[1] in ('qr', 'cover')
    and (select private.is_active_member())
  );

drop policy if exists club_media_admin_insert on storage.objects;
create policy club_media_admin_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'club-media'
    and (select private.is_admin())
  );

drop policy if exists club_media_admin_update on storage.objects;
create policy club_media_admin_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'club-media'
    and (select private.is_admin())
  )
  with check (
    bucket_id = 'club-media'
    and (select private.is_admin())
  );

drop policy if exists club_media_admin_delete on storage.objects;
create policy club_media_admin_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'club-media'
    and (select private.is_admin())
  );

-- Receipts: path format receipts/<member_id>/<filename>
drop policy if exists club_media_receipt_select on storage.objects;
create policy club_media_receipt_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'club-media'
    and (storage.foldername(name))[1] = 'receipts'
    and (
      (select private.is_admin())
      or (storage.foldername(name))[2] = (select private.current_member_id())::text
    )
  );

drop policy if exists club_media_receipt_insert on storage.objects;
create policy club_media_receipt_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'club-media'
    and (storage.foldername(name))[1] = 'receipts'
    and (storage.foldername(name))[2] = (select private.current_member_id())::text
  );

drop policy if exists club_media_receipt_update on storage.objects;
create policy club_media_receipt_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'club-media'
    and (storage.foldername(name))[1] = 'receipts'
    and (storage.foldername(name))[2] = (select private.current_member_id())::text
  )
  with check (
    bucket_id = 'club-media'
    and (storage.foldername(name))[1] = 'receipts'
    and (storage.foldername(name))[2] = (select private.current_member_id())::text
  );

-- =============================================================================
-- 8. Clean Initial Defaults (Zero Mock Data!)
-- =============================================================================

insert into public.app_settings (key, value) values
  ('group_name', 'CLB Pickleball Giải pháp Bảo hiểm'),
  ('organization_name', 'Bộ phận Giải pháp Bảo hiểm • Techcombank'),
  ('welcome_message', 'Chào mừng các thành viên! Chọn buổi chơi trong tuần để giữ sân nhé.'),
  ('admin_emails', 'tienhp11690@gmail.com'),
  ('allow_auto_provision', 'true'),
  ('allow_member_self_edit', 'false'),
  ('bank_name', 'Techcombank'),
  ('bank_account_number', ''),
  ('bank_account_holder', ''),
  ('transfer_note_template', 'TCB PB [Ten] Dong quy'),
  ('qr_path', ''),
  ('club_cover_path', ''),
  ('default_weeks_ahead', '4'),
  ('default_invite_expiry_hours', '168')
on conflict (key) do nothing;

insert into public.member_labels (name, color, description, is_system) values
  ('Đánh cố định', '#059669', 'Thành viên tham gia đều hàng tuần và đóng quỹ cố định', true),
  ('Tham gia xé vé', '#d97706', 'Thành viên tham gia linh hoạt theo từng buổi', true),
  ('Mới nhập môn', '#2563eb', 'Thành viên mới làm quen bộ môn Pickleball', false)
on conflict (name) do nothing;
