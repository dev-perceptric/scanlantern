-- Phone logins. They share the sessions table, so a password reset logs phones out too.
alter table sessions
  add column kind text not null default 'web' check (kind in ('web', 'mobile')),
  add column last_used_at timestamptz not null default now();
create index sessions_expires on sessions (expires_at);
