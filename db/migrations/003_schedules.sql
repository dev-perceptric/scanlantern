-- Schedules pick their own start day, clock time and time zone, and can run once or every 3 months.

alter table targets drop constraint targets_schedule_check;
alter table targets add constraint targets_schedule_check
  check (schedule in ('off','once','daily','weekly','monthly','quarterly'));

-- First run as a wall-clock time in schedule_tz, like '2026-12-20T02:00'. Later runs repeat from it.
alter table targets add column schedule_start text
  check (schedule_start ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$');
alter table targets add column schedule_tz text;

-- The zone last picked in this workspace, offered first on the next schedule form.
alter table workspaces add column time_zone text;

-- Older schedules keep running from their next run, in UTC.
update targets
set schedule_start = to_char(next_run_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI'), schedule_tz = 'UTC'
where schedule <> 'off' and next_run_at is not null;
update targets set schedule = 'off' where schedule <> 'off' and schedule_start is null;

create index targets_due on targets(next_run_at) where schedule <> 'off';
