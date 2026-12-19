-- Admin panel: staff accounts, suspended workspaces, paused targets, manual plans, abuse reports and "view as".

-- Staff who can open /admin. Set only with scripts/make-admin.ts.
alter table users add column is_admin boolean not null default false;

-- A suspended workspace can still log in and read, but nothing scans and the API answers 403.
alter table workspaces
  add column suspended_at     timestamptz,
  add column suspended_reason text,
  -- A plan set by hand for a deal. Stripe webhooks leave the plan alone while this is set.
  add column plan_override    text check (plan_override in ('free','starter','pro','msp'));

-- A paused target is never scanned, by hand, by schedule or by an agent, until staff unpause it.
alter table targets
  add column paused_at     timestamptz,
  add column paused_reason text;

-- Staff can open a workspace read-only. The session remembers which one.
alter table sessions add column view_as uuid references workspaces(id) on delete set null;

create table abuse_reports (
  id          uuid primary key default gen_random_uuid(),
  target_id   uuid references targets(id) on delete set null,
  host        text not null,
  reporter    text not null,
  received_at timestamptz not null default now(),
  notes       text not null default '',
  status      text not null default 'open' check (status in ('open','paused','closed')),
  created_by  uuid references users(id) on delete set null,
  updated_at  timestamptz not null default now()
);
create index abuse_reports_status on abuse_reports(status, received_at desc);

-- What the worker last said about itself: when it last checked in, disk use, and the OpenVAS feed.
insert into app_settings(key, value) values ('worker_status', '{}') on conflict do nothing;
