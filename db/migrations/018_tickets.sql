-- Ticket sync: findings become Jira, Linear or GitHub tickets, and close when a scan proves the fix.

create table ticket_links (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references workspaces(id) on delete cascade,
  kind             text not null check (kind in ('jira', 'linear', 'github')),
  -- Jira: the site's https URL. Others: null.
  site             text,
  -- Jira: the account email the token belongs to. Others: null.
  account          text,
  token_sealed     text not null,
  -- Jira: project key. Linear: team id. GitHub: owner/repo. Null until picked.
  project          text,
  project_name     text,
  -- Jira only: the issue type id and name.
  issue_type       text,
  issue_type_name  text,
  mode             text not null default 'auto' check (mode in ('auto', 'manual')),
  min_severity     text not null default 'high' check (min_severity in ('critical', 'high', 'medium', 'low', 'info')),
  include_evidence boolean not null default false,
  -- setup: connected but not finished. ok: syncing. broken: paused until someone fixes the token or project.
  status           text not null default 'setup' check (status in ('setup', 'ok', 'broken')),
  last_error       text,
  broken_emailed   boolean not null default false,
  -- Set by a 429 so the whole link waits, keeping jobs in order.
  paused_until     timestamptz,
  created_by       uuid references users(id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (workspace_id, kind),
  check ((kind = 'jira') = (site is not null)),
  check ((kind = 'jira') = (account is not null))
);

create table finding_tickets (
  id              uuid primary key default gen_random_uuid(),
  link_id         uuid not null references ticket_links(id) on delete cascade,
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  -- Null once the finding is gone (its target was removed). The ticket stays in the tracker.
  finding_id      uuid references findings(id) on delete set null,
  title           text not null,
  -- The tracker's id (Jira id, Linear id, GitHub issue number), the short key people see, and the web link.
  external_id     text,
  external_key    text,
  external_url    text,
  -- pending: not made yet. deleted: someone deleted it in the tracker.
  state           text not null default 'pending' check (state in ('pending', 'open', 'closed', 'deleted')),
  -- When we last checked a ticket for a finding the scans still see, so "still seen" comments go out once a week at most.
  checked_at      timestamptz,
  last_synced_at  timestamptz,
  created_at      timestamptz not null default now(),
  unique (finding_id, link_id)
);
create index finding_tickets_finding on finding_tickets (finding_id);

create table ticket_jobs (
  id           bigserial primary key,
  ticket_id    uuid not null references finding_tickets(id) on delete cascade,
  link_id      uuid not null references ticket_links(id) on delete cascade,
  action       text not null check (action in ('create', 'close', 'reopen', 'comment', 'check')),
  note         text,
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts     int not null default 0,
  next_try_at  timestamptz not null default now(),
  error        text,
  created_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create index ticket_jobs_due on ticket_jobs (link_id, id) where status in ('queued', 'running');
