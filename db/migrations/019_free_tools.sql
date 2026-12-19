-- Free public tools (SSL checker, email security, security headers). No account needed.
-- Each run is saved so the result has a share link, and so the same host and tool within
-- 10 minutes gets the saved result. Rows are deleted after 30 days.

create table tool_results (
  id          text primary key,
  tool        text not null check (tool in ('ssl-checker', 'email-security', 'security-headers')),
  host        text not null,
  result      jsonb not null,
  created_at  timestamptz not null default now()
);

create index tool_results_recent on tool_results (tool, host, created_at desc);
create index tool_results_age on tool_results (created_at);
