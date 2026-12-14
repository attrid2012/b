-- Apex automatic notifications: run this once in the Supabase SQL editor.

create extension if not exists pgcrypto;

create table if not exists public.scheduled_messages (
  id           uuid primary key default gen_random_uuid(),
  ref          text unique not null,            -- id of the reminder, appointment or payment in the app
  send_at      timestamptz not null,            -- when to send
  phone        text,                            -- WhatsApp number in +91XXXXXXXXXX form (optional)
  email        text,                            -- email address (optional)
  subject      text,
  text         text not null,
  status       text not null default 'pending', -- pending | sent | failed | cancelled
  wa_status    text,                            -- sent when the WhatsApp part went out
  email_status text,                            -- sent when the email part went out
  attempts     int  not null default 0,
  error        text,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz
);

create index if not exists scheduled_messages_due_idx
  on public.scheduled_messages (status, send_at);

-- Row level security ON with no policies: nobody can read or write this table
-- from a browser. Only the two server functions (which use the service key) can.
alter table public.scheduled_messages enable row level security;
