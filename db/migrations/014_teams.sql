-- Teams and MSP client workspaces.

-- A client workspace sits under an MSP workspace. Members of the MSP workspace can open every client with the same role.
-- Clients have no clients of their own, and their plan follows the MSP workspace's plan.
alter table workspaces add column parent_id uuid references workspaces(id) on delete cascade;
alter table workspaces add constraint workspaces_not_own_parent check (parent_id is distinct from id);
create index workspaces_parent on workspaces (parent_id) where parent_id is not null;

-- The workspace this login session is looking at. Null means the first one the user belongs to.
alter table sessions add column workspace_id uuid references workspaces(id) on delete set null;

create table invites (
  id            text primary key,              -- sha256 of the emailed token
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  email         text not null check (email = lower(email) and char_length(email) <= 254),
  role          text not null check (role in ('admin', 'member', 'viewer')),
  invited_by    uuid references users(id) on delete set null,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  accepted_at   timestamptz
);
create unique index invites_open on invites (workspace_id, email) where accepted_at is null;
