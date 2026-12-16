-- Reports: white-label branding, share links, PDF reports and report schedules.

-- Branding shown on reports and report emails. Used only on plans with white-label.
alter table workspaces
  add column brand_name        text check (char_length(brand_name) <= 80),
  add column brand_color       text check (brand_color ~ '^#[0-9a-f]{6}$'),
  add column brand_logo        bytea check (octet_length(brand_logo) <= 262144),
  add column brand_logo_type   text check (brand_logo_type in ('image/png', 'image/jpeg', 'image/webp')),
  add column brand_footer      text check (char_length(brand_footer) <= 300),
  add column brand_hide_us     boolean not null default false;

-- Emailed on a repeat, like a target's scan schedule.
create table report_schedules (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 80),
  kind         text not null check (kind in ('executive', 'technical')),
  target_id    uuid references targets(id) on delete cascade,
  tag          text,
  recipients   text[] not null check (cardinality(recipients) between 1 and 10),
  schedule     text not null check (schedule in ('weekly', 'monthly', 'quarterly')),
  start        text not null,
  time_zone    text not null,
  next_run_at  timestamptz,
  last_run_at  timestamptz,
  created_by   uuid references users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index report_schedules_due on report_schedules (next_run_at) where next_run_at is not null;

-- A link that shows a live report without a login. Only the sha256 of the token is stored.
create table report_links (
  id           text primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind         text not null check (kind in ('executive', 'technical')),
  target_id    uuid references targets(id) on delete cascade,
  tag          text,
  label        text not null default '',
  expires_at   timestamptz not null,
  created_by   uuid references users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index report_links_workspace on report_links (workspace_id, created_at desc);

-- PDF reports the worker makes, on request or from a schedule.
create table reports (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  schedule_id  uuid references report_schedules(id) on delete set null,
  link_id      text references report_links(id) on delete set null,
  kind         text not null check (kind in ('executive', 'technical')),
  target_id    uuid references targets(id) on delete set null,
  tag          text,
  title        text not null,
  recipients   text[] not null default '{}',
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  error        text,
  pdf          bytea,
  requested_by uuid references users(id) on delete set null,
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  finished_at  timestamptz
);
create index reports_workspace on reports (workspace_id, created_at desc);
create index reports_waiting on reports (created_at) where status in ('queued', 'running');
