-- Bring your own Nessus: results imported from a .nessus file or synced from a Nessus or Tenable account.

-- An imported result is saved as a finished scan with trigger 'import'.
alter table scans drop constraint scans_trigger_check;
alter table scans add constraint scans_trigger_check check (trigger in ('manual','schedule','verify','rescan','import'));

-- One Nessus or Tenable account per workspace. The API keys live only in "secret", encrypted with APP_SECRET.
create table nessus_links (
  workspace_id       uuid primary key references workspaces(id) on delete cascade,
  base_url           text not null,
  secret             text not null,
  allow_self_signed  boolean not null default false,
  sync_requested_at  timestamptz,               -- someone asked for a sync; the worker clears it when it starts
  synced_at          timestamptz,               -- when the worker last started a sync
  error              text,                      -- why the last sync failed, in plain words
  updated_by         uuid references users(id) on delete set null,
  updated_at         timestamptz not null default now()
);
create index nessus_links_due on nessus_links (synced_at nulls first);

-- Scans in that account. Picked ones are imported whenever Nessus changes them.
create table nessus_scans (
  workspace_id          uuid not null references nessus_links(workspace_id) on delete cascade,
  scan_id               text not null,
  name                  text not null,
  status                text not null default '',
  modified_at           timestamptz,
  imported_modified_at  timestamptz,
  picked                boolean not null default false,
  primary key (workspace_id, scan_id)
);
