-- Risk tools: tags, CVSS and EPSS scores, and risk rules.

-- Tags on targets show on all their findings. Findings can carry extra tags of their own.
alter table targets add column tags text[] not null default '{}';
alter table findings add column tags text[] not null default '{}';

-- Scores. cvss comes from the scanner. epss and kev come from the daily CVE refresh, using the finding's CVEs.
alter table findings
  add column cves             text[] not null default '{}',
  add column cvss_score       numeric(3,1) check (cvss_score between 0 and 10),
  add column cvss_vector      text,
  add column epss             numeric(6,5) check (epss between 0 and 1),
  add column epss_percentile  numeric(6,5) check (epss_percentile between 0 and 1),
  add column kev              boolean not null default false;

-- The severity the scanner gave. "severity" is what we show, which a rule may change.
alter table findings add column scanner_severity text check (scanner_severity in ('critical','high','medium','low','info'));
update findings set scanner_severity = severity;
alter table findings alter column scanner_severity set not null;

-- EPSS and the CISA Known Exploited list, per CVE.
create table cve_scores (
  cve             text primary key,
  epss            numeric(6,5),
  epss_percentile numeric(6,5),
  kev             boolean not null default false,
  updated_at      timestamptz not null default now()
);

-- A rule accepts a risk or changes its severity wherever it matches, now and in later scans.
create table risk_rules (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references workspaces(id) on delete cascade,
  match_title     text,                        -- exact finding title, or null for any
  match_severity  text check (match_severity in ('critical','high','medium','low','info')),
  scope           text not null check (scope in ('all','target','tag')),
  scope_target_id uuid references targets(id) on delete cascade,
  scope_tag       text,
  action          text not null check (action in ('accept','severity')),
  new_severity    text check (new_severity in ('critical','high','medium','low','info')),
  reason          text not null,
  expires_at      timestamptz,
  created_by      uuid references users(id) on delete set null,
  created_at      timestamptz not null default now(),
  check (match_title is not null or match_severity is not null),
  check (scope <> 'target' or scope_target_id is not null),
  check (scope <> 'tag' or scope_tag is not null),
  check (action <> 'severity' or new_severity is not null)
);
create index risk_rules_ws on risk_rules(workspace_id);

alter table findings add column rule_id uuid references risk_rules(id) on delete set null;

alter table finding_events drop constraint finding_events_kind_check;
alter table finding_events add constraint finding_events_kind_check
  check (kind in ('status','comment','auto_fixed','reopened','rule_accepted','rule_released','rule_severity'));
