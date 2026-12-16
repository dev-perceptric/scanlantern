-- Internal agents: a small program a customer runs inside their network. It pulls scan jobs for their private networks over HTTPS.
create table agents (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  name          text not null check (length(name) between 1 and 60),
  secret_hash   text not null,               -- sha256 of the agent's secret; the secret itself is shown once
  created_by    uuid references users(id) on delete set null,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz,
  last_ip       text,
  version       text,
  hostname      text,
  os            text
);
create index agents_workspace on agents (workspace_id);

-- A target with an agent is a private network (like 10.0.0.0/24) that only that agent scans.
alter table targets add column agent_id uuid references agents(id) on delete cascade;
create index targets_agent on targets (agent_id) where agent_id is not null;

alter table targets drop constraint targets_verify_method_check;
alter table targets add constraint targets_verify_method_check check (verify_method in ('dns','file','parent','agent'));
