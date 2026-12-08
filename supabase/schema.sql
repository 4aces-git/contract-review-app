-- Contract Review: Supabase schema + RLS. Run once in the SQL editor of the
-- project https://guumribcqnirwxpaovni.supabase.co (Dashboard > SQL Editor).
-- The app has no auth, so everything is granted to the `anon` role only as
-- narrowly as the app needs.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- feedback
create table if not exists public.feedback (
  id         uuid primary key default gen_random_uuid(),
  rating     smallint not null check (rating between 1 and 5),
  feedback   text not null check (char_length(btrim(feedback)) between 1 and 2000),
  name       text check (name is null or char_length(name) <= 100),
  email      text check (email is null or (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

revoke all on public.feedback from anon, authenticated;
grant insert on public.feedback to anon;

drop policy if exists "feedback public insert" on public.feedback;
create policy "feedback public insert" on public.feedback
  for insert to anon with check (true);
-- No SELECT / UPDATE / DELETE policies: anon cannot read, change or remove feedback.

-- ----------------------------------------------------------- chat_messages
create table if not exists public.chat_messages (
  id            uuid primary key default gen_random_uuid(),
  contract_name text not null check (char_length(btrim(contract_name)) > 0),
  question      text not null,
  response      text not null,
  citation      text[],
  reasoning     text,
  created_at    timestamptz not null default now()
);

create index if not exists chat_messages_contract_created_idx
  on public.chat_messages (contract_name, created_at);
-- Serves the history list (most recent activity across contracts).
create index if not exists chat_messages_created_idx
  on public.chat_messages (created_at desc);

alter table public.chat_messages enable row level security;

revoke all on public.chat_messages from anon, authenticated;
grant select, insert on public.chat_messages to anon;

drop policy if exists "chat_messages public insert" on public.chat_messages;
create policy "chat_messages public insert" on public.chat_messages
  for insert to anon with check (true);

drop policy if exists "chat_messages public select" on public.chat_messages;
create policy "chat_messages public select" on public.chat_messages
  for select to anon using (true);
-- No UPDATE / DELETE policies: saved chats are append-only for the app.
