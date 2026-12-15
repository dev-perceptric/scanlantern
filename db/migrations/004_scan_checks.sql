-- Which scans a run or a schedule does. Null means every scan, including ones added later.
alter table scans add column checks text[];
alter table targets add column schedule_checks text[];
