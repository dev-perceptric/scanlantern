-- File scanning: results of files sent by API or uploaded in the app. The files themselves are never stored.
create table file_scans (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references workspaces(id) on delete cascade,
  api_key_id        uuid references api_keys(id) on delete set null,
  requested_by      uuid references users(id) on delete set null,
  source            text not null check (source in ('api', 'url', 'app')),
  status            text not null default 'queued' check (status in ('queued', 'scanning', 'done', 'failed')),
  file_name         text not null default '' check (char_length(file_name) <= 255),
  source_url        text check (char_length(source_url) <= 2000),
  size              bigint,
  mime              text,
  kind              text,
  sha256            text,
  sha1              text,
  md5               text,
  verdict           text check (verdict in ('clean', 'risky', 'malicious')),
  findings          jsonb not null default '[]',
  engines           jsonb,
  metadata          jsonb not null default '{}',
  error             text,
  callback_url      text check (char_length(callback_url) <= 2000),
  callback_status   text check (callback_status in ('waiting', 'queued', 'sending', 'sent', 'failed')),
  callback_attempts int not null default 0,
  callback_next_at  timestamptz,
  callback_error    text,
  created_at        timestamptz not null default now(),
  finished_at       timestamptz
);
create index file_scans_workspace on file_scans (workspace_id, created_at desc);
create index file_scans_callbacks on file_scans (callback_next_at) where callback_status = 'queued';
create index file_scans_open on file_scans (created_at) where status in ('queued', 'scanning');
create index file_scans_sha256 on file_scans (workspace_id, sha256);

-- Hashes of known bad files (MalwareBazaar), checked on every scan without sending the hash anywhere.
create table bad_hashes (
  sha256    text primary key,
  name      text not null default '',
  source    text not null,
  added_at  timestamptz not null default now()
);

-- Signs file scan callbacks so the receiver can trust them.
alter table workspaces add column callback_secret_sealed text;
