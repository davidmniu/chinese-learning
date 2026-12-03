-- Heritage Mandarin SRS: Supabase PostgreSQL Schema & RLS Policies
-- Run this in Supabase Dashboard -> SQL Editor (or via supabase db push)

create table if not exists public.card_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id text not null,
  status text not null check (status in ('new', 'learning', 'review', 'relearning', 'known')),
  known_timestamp bigint,
  due_timestamp bigint not null,
  stability double precision not null default 0,
  difficulty double precision not null default 0,
  reps integer not null default 0,
  lapses integer not null default 0,
  last_review_timestamp bigint,
  scheduled_days integer not null default 0,
  elapsed_days integer not null default 0,
  learning_steps integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, card_id)
);

create index if not exists idx_card_progress_user_due
  on public.card_progress (user_id, status, due_timestamp);

create table if not exists public.review_logs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id text not null,
  rating smallint not null check (rating in (1, 2)),
  review_timestamp bigint not null,
  elapsed_days integer not null default 0,
  scheduled_days integer not null default 0,
  was_new boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_review_logs_user_ts
  on public.review_logs (user_id, review_timestamp desc);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_new_cap integer not null default 15,
  throttle_paused boolean not null default false,
  start_date_timestamp bigint not null,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security (RLS)
alter table public.card_progress enable row level security;
alter table public.review_logs enable row level security;
alter table public.user_settings enable row level security;

-- Strict owner-only policies (authenticated role only, initPlan-cached auth.uid())
create policy "Users manage own card_progress"
  on public.card_progress
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage own review_logs"
  on public.review_logs
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage own user_settings"
  on public.user_settings
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
