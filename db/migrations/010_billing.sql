-- Billing with Stripe, and password resets by email.

-- Stripe owns the subscription; these columns copy what its webhooks last told us.
alter table workspaces
  add column stripe_customer_id      text unique,
  add column stripe_subscription_id  text unique,
  add column billing_status          text,               -- Stripe's subscription status, like 'active' or 'past_due'
  add column billing_period_end      timestamptz,        -- when the current paid month ends
  add column billing_cancel_at_end   boolean not null default false;

-- Each Stripe event is handled once, even when Stripe sends it again.
create table stripe_events (
  id          text primary key,
  type        text not null,
  received_at timestamptz not null default now()
);

-- A reset link works once, for one hour. Only the sha256 of its token is stored.
create table password_resets (
  id         text primary key,
  user_id    uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz
);
create index password_resets_user on password_resets(user_id);
