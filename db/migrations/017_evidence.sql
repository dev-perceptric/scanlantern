-- SOC 2 evidence packs, and the history of removed targets so packs still cover them.

-- A removed target keeps its scans, findings and finding history here for 400 days.
create table archived_targets (
  id            uuid primary key,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  host          text not null,
  verify_method text,
  verified_at   timestamptz,
  schedule      text,
  added_at      timestamptz not null,
  archived_at   timestamptz not null default now(),
  archived_by   uuid references users(id) on delete set null,
  scans         jsonb not null default '[]',
  findings      jsonb not null default '[]',
  events        jsonb not null default '[]'
);
create index archived_targets_workspace on archived_targets (workspace_id, archived_at);

create table evidence_packs (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  period_start  date not null,
  period_end    date not null,
  time_zone     text not null default 'UTC',
  status        text not null default 'queued' check (status in ('queued', 'building', 'ready', 'failed', 'expired')),
  error         text,
  summary       jsonb,
  render_token  text,
  file_name     text,
  size          bigint,
  sha256        text,
  source        text not null default 'app' check (source in ('app', 'api')),
  requested_by  uuid references users(id) on delete set null,
  created_at    timestamptz not null default now(),
  started_at    timestamptz,
  finished_at   timestamptz,
  expires_at    timestamptz,
  check (period_end >= period_start)
);
create index evidence_packs_workspace on evidence_packs (workspace_id, created_at desc);
-- One pack in the works per workspace at a time.
create unique index evidence_packs_one_busy on evidence_packs (workspace_id) where status in ('queued', 'building');
