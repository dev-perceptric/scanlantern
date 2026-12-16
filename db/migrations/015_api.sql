-- Public API keys. Each key belongs to one workspace and can read, or read and write.
create table api_keys (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 80),
  access        text not null check (access in ('read', 'write')),
  -- The start of the key, shown in the app so people can tell keys apart. The rest is never stored.
  prefix        text not null,
  key_hash      text not null unique,
  created_by    uuid references users(id) on delete set null,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz
);
create index api_keys_workspace on api_keys (workspace_id);
