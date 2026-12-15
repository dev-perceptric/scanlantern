-- An API to scan on a target: an OpenAPI/Swagger definition (link or uploaded file) or a GraphQL endpoint.
-- Every request goes to base_url, which must be on the target's own host.
create table target_apis (
  target_id        uuid primary key references targets(id) on delete cascade,
  kind             text not null check (kind in ('openapi', 'graphql')),
  definition_url   text,
  definition_file  text,
  base_url         text not null,
  updated_by       uuid references users(id) on delete set null,
  updated_at       timestamptz not null default now()
);
