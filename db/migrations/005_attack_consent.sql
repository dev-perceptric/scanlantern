-- Who said the attack scan may run on a target, and when. The worker won't run it without this.
alter table targets add column attack_ok_at timestamptz;
alter table targets add column attack_ok_by uuid references users(id) on delete set null;
