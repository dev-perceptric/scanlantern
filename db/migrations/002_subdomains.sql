-- Subdomains found under a verified main domain, from public sources (certificate logs, passive DNS).

create table subdomains (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references workspaces(id) on delete cascade,
  target_id          uuid not null references targets(id) on delete cascade, -- the main domain it was found under
  host               text not null check (host = lower(host)),
  addresses          text[] not null default '{}', -- where it pointed at the last check; empty if it didn't resolve
  cname              text,
  sources            text[] not null default '{}',
  first_seen_scan_id uuid references scans(id) on delete set null,
  last_seen_scan_id  uuid references scans(id) on delete set null,
  first_seen_at      timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  unique (target_id, host)
);
create index subdomains_ws on subdomains(workspace_id, first_seen_at desc);
