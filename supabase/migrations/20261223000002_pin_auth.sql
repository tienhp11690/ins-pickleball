-- Migration: Private bcrypt PIN auth & Admin/Self PIN management RPCs
-- Applied on Supabase project INS Pickleball (tmnfurkrxuimqqcjsgou)
alter table public.members
  add column if not exists pin_enabled boolean not null default false;

create table if not exists private.member_pins (
  member_id bigint primary key references public.members(id) on delete cascade,
  pin_hash text not null,
  updated_at timestamptz not null default now()
);

create table if not exists private.pin_attempts (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.members(id) on delete cascade,
  ip_address text not null default '',
  succeeded boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists pin_attempts_lookup_idx
  on private.pin_attempts (member_id, ip_address, created_at);
