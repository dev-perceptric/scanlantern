-- How scans log in to a target. Header values and passwords live only in "secret", encrypted with APP_SECRET.
create table target_logins (
  target_id       uuid primary key references targets(id) on delete cascade,
  method          text not null check (method in ('headers', 'form')),
  header_names    text[] not null default '{}',
  login_url       text,
  user_field      text,
  pass_field      text,
  username        text,
  logged_in_text  text,
  secret          text not null,
  updated_by      uuid references users(id) on delete set null,
  updated_at      timestamptz not null default now()
);
