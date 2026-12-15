-- ScanLantern: first schema

create extension if not exists pgcrypto;

create table users (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique check (email = lower(email)),
  name          text not null default '',
  password_hash text not null,
  totp_secret   text,
  totp_enabled  boolean not null default false,
  created_at    timestamptz not null default now()
);

create table sessions (
  id          text primary key,              -- sha256 of the cookie token
  user_id     uuid not null references users(id) on delete cascade,
  pending_2fa boolean not null default false, -- password ok, waiting for the 2FA code
  ip          text,
  user_agent  text,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index sessions_user on sessions(user_id);

create table workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  plan        text not null default 'free' check (plan in ('free','starter','pro','msp')),
  alert_email text,
  created_at  timestamptz not null default now()
);

create table memberships (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id      uuid not null references users(id) on delete cascade,
  role         text not null check (role in ('owner','admin','member','viewer')),
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index memberships_user on memberships(user_id);

create table targets (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references workspaces(id) on delete cascade,
  host               text not null check (host = lower(host)),
  verify_token       text not null,
  verified_at        timestamptz,
  verify_method      text check (verify_method in ('dns','file','parent')),
  verify_checked_at  timestamptz,
  verify_lapsed      boolean not null default false,
  consent_at         timestamptz not null,
  consent_ip         text,
  consent_user_id    uuid references users(id) on delete set null,
  schedule           text not null default 'off' check (schedule in ('off','daily','weekly','monthly')),
  next_run_at        timestamptz,
  created_at         timestamptz not null default now(),
  unique (workspace_id, host)
);

create table scans (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  target_id     uuid not null references targets(id) on delete cascade,
  requested_by  uuid references users(id) on delete set null,
  trigger       text not null check (trigger in ('manual','schedule','verify','rescan')),
  status        text not null default 'queued' check (status in ('queued','running','done','failed','canceled')),
  steps         jsonb not null default '[]',
  error         text,
  created_at    timestamptz not null default now(),
  started_at    timestamptz,
  finished_at   timestamptz,
  heartbeat_at  timestamptz
);
create index scans_queue on scans(created_at) where status = 'queued';
create index scans_target on scans(target_id, created_at desc);
-- one queued or running scan per target
create unique index scans_one_active on scans(target_id) where status in ('queued','running');

create table findings (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references workspaces(id) on delete cascade,
  target_id          uuid not null references targets(id) on delete cascade,
  fingerprint        text not null,
  scanner            text not null,
  severity           text not null check (severity in ('critical','high','medium','low','info')),
  title              text not null,
  summary            text not null default '',
  fix                jsonb not null default '[]',
  evidence           text not null default '',
  refs               jsonb not null default '[]',
  status             text not null default 'open' check (status in ('open','accepted','false_positive','fixed')),
  reopened           boolean not null default false,
  first_seen_scan_id uuid references scans(id) on delete set null,
  last_seen_scan_id  uuid references scans(id) on delete set null,
  first_seen_at      timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  fixed_at           timestamptz,
  unique (target_id, fingerprint)
);
create index findings_ws on findings(workspace_id, status, severity);

create table finding_events (
  id          bigserial primary key,
  finding_id  uuid not null references findings(id) on delete cascade,
  user_id     uuid references users(id) on delete set null,
  kind        text not null check (kind in ('status','comment','auto_fixed','reopened')),
  from_status text,
  to_status   text,
  note        text,
  created_at  timestamptz not null default now()
);
create index finding_events_finding on finding_events(finding_id, created_at);

create table rate_limits (
  key          text primary key,
  window_start timestamptz not null,
  count        int not null
);

create table audit_log (
  id           bigserial primary key,
  workspace_id uuid references workspaces(id) on delete cascade,
  user_id      uuid references users(id) on delete set null,
  action       text not null,
  detail       jsonb not null default '{}',
  ip           text,
  created_at   timestamptz not null default now()
);
create index audit_ws on audit_log(workspace_id, created_at desc);

create table app_settings (
  key   text primary key,
  value jsonb not null
);
insert into app_settings(key, value) values ('scans_paused', 'false');
