-- Radical Spaced Repetition: Dedicated Supabase tables & settings column
-- Keeps radical FSRS state & logs strictly separated from character study metrics.

create table if not exists public.radical_progress (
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

create index if not exists idx_radical_progress_user_due
  on public.radical_progress (user_id, status, due_timestamp);

create table if not exists public.radical_logs (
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

create index if not exists idx_radical_logs_user_ts
  on public.radical_logs (user_id, review_timestamp desc);

alter table public.user_settings
  add column if not exists radical_daily_new_cap integer not null default 5;

alter table public.radical_progress enable row level security;
alter table public.radical_logs enable row level security;

create policy "Users manage own radical_progress"
  on public.radical_progress
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage own radical_logs"
  on public.radical_logs
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
