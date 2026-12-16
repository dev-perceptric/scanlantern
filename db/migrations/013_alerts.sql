-- Alerts: channels (email, Slack, Microsoft Teams, webhooks) and an outbox of deliveries with retries.

create table alert_channels (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references workspaces(id) on delete cascade,
  kind           text not null check (kind in ('email', 'slack', 'teams', 'webhook')),
  name           text not null check (char_length(name) between 1 and 80),
  -- Email channels: the address. Others: null.
  address        text check (char_length(address) <= 254),
  -- Slack, Teams and webhook URLs hold secrets, so they are stored encrypted.
  url_sealed     text,
  -- The URL's host name, so the app can show where alerts go without decrypting the URL.
  url_host       text,
  -- Webhooks: the signing secret, encrypted.
  secret_sealed  text,
  events         text[] not null check (cardinality(events) >= 1),
  min_severity   text not null default 'high' check (min_severity in ('critical', 'high', 'medium', 'low', 'info')),
  -- Only targets (and their findings) with this tag. Null means all targets.
  tag            text,
  enabled        boolean not null default true,
  last_status    text check (last_status in ('sent', 'failed')),
  last_error     text,
  last_sent_at   timestamptz,
  created_by     uuid references users(id) on delete set null,
  created_at     timestamptz not null default now(),
  check ((kind = 'email') = (address is not null)),
  check ((kind = 'email') = (url_sealed is null)),
  check ((url_sealed is null) = (url_host is null)),
  check ((kind = 'webhook') = (secret_sealed is not null))
);
create index alert_channels_workspace on alert_channels (workspace_id);

create table alert_deliveries (
  id               uuid primary key default gen_random_uuid(),
  channel_id       uuid not null references alert_channels(id) on delete cascade,
  workspace_id     uuid not null references workspaces(id) on delete cascade,
  event            text not null,
  payload          jsonb not null,
  status           text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  attempts         int not null default 0,
  next_attempt_at  timestamptz not null default now(),
  response_code    int,
  error            text,
  created_at       timestamptz not null default now(),
  sent_at          timestamptz
);
create index alert_deliveries_due on alert_deliveries (next_attempt_at) where status in ('queued', 'sending');
create index alert_deliveries_workspace on alert_deliveries (workspace_id, created_at desc);

-- The old single alert address becomes an email channel with the same behavior: new high and critical problems, and new subdomains.
insert into alert_channels (workspace_id, kind, name, address, events, min_severity)
select id, 'email', 'Alert email', alert_email, '{finding.new,subdomain.new}', 'high'
from workspaces where alert_email is not null;
